import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createScannerCollector,
  parseGoPlus,
  parseBlockscout,
  parseTronscan,
  parseBlacklistCall,
  tronAccountHex,
} from '../lib/aml-scanners.ts';
import { securityFlags } from '../lib/aml-scanner-types.ts';
import { buildAMLReview, validScannerFeed, amlExplanation } from '../lib/aml-review.ts';
import { amlReport, amlText } from '../bot/reports.mjs';
import { amlReportData } from '../lib/pdf-reports.ts';
import { localExplorer } from '../app/api/explorer/route.ts';
import { refreshAML } from '../lib/aml-refresh.ts';
import ofac from '../lib/ofac-snapshot.json' with { type: 'json' };
import additional from '../lib/aml-additional.json' with { type: 'json' };

const address = '0x' + '1'.repeat(40),
  peer = '0x' + '2'.repeat(40);
const go = () => ({
  code: 1,
  result: { ...Object.fromEntries(securityFlags.map((f) => [f, '0'])), number_of_malicious_contracts_created: '0' },
});
const bundle = {
  transfers: [{ id: 'one', hash: 'tx', from: peer, to: address, amount: '1', asset: 'native', symbol: 'ETH' }],
};

test('GoPlus parses explicit flags, preserves source attribution and never turns unknown into clean', () => {
  const data = go();
  data.result.phishing_activities = '1';
  data.result.data_source = 'SlowMist';
  data.result.mixer = null;
  const parsed = parseGoPlus(data);
  assert.equal(parsed.status, 'partial');
  assert.equal(parsed.findings.length, 1);
  assert.equal(parsed.findings[0].attribution, 'SlowMist');
  assert.throws(() => parseGoPlus({ code: 1, result: {} }));
  assert.throws(() => parseGoPlus({ code: 429, result: data.result }));
  assert.equal(parseGoPlus(go()).status, 'ok');
});

test('Blockscout only uses public labels and scam flag, not contract verification or private tags', () => {
  const data = {
    hash: address,
    is_scam: false,
    is_verified: true,
    name: 'Binance',
    public_tags: [{ label: 'Exchange' }],
    private_tags: [{ label: 'SECRET' }],
  };
  const result = parseBlockscout(data, address);
  assert.equal(result.findings.filter((f) => f.kind === 'risk').length, 0);
  assert(!JSON.stringify(result).includes('SECRET'));
  assert.throws(() => parseBlockscout({ ...data, hash: peer }, address));
  assert.equal(parseBlockscout({ ...data, is_scam: undefined }, address).status, 'partial');
  assert.equal(parseBlockscout({ ...data, is_scam: true }, address).findings[0].kind, 'risk');
});

test('TRONSCAN separates risk tags from ordinary attribution and rejects error payloads', () => {
  const result = parseTronscan({ redTag: 'Reported phishing', blueTag: '', greyTag: '', publicTag: 'Wallet' });
  assert.deepEqual(
    result.findings.map((f) => f.kind),
    ['risk', 'label'],
  );
  assert.throws(() => parseTronscan({ code: 401 }));
});

test('collector combines providers, caches concurrent requests and never leaks server keys', async () => {
  const urls = [];
  const collect = createScannerCollector(async (url, headers, body) => {
    urls.push(url);
    if (body) return { jsonrpc: '2.0', id: 1, result: '0x' + '0'.repeat(64) };
    return url.includes('goplus') ? go() : { hash: address, is_scam: false, public_tags: [] };
  }, {});
  const [first, second] = await Promise.all([collect('ethereum', address), collect('ethereum', address)]);
  assert.equal(urls.length, 4, 'GoPlus, Blockscout and two stablecoin contract calls, once');
  assert.deepEqual(first, second);
  assert(validScannerFeed(first, 'ethereum', address));
  assert.deepEqual(
    first.sources.map((s) => s.id),
    ['goplus', 'blockscout', 'stablecoin', 'chainalysis'],
  );
  const chainalysis = first.sources.find((s) => s.id === 'chainalysis');
  assert.equal(chainalysis.status, 'not_configured');
  const tron = createScannerCollector(
    async (url, headers) =>
      url.includes('goplus') ? go() : { redTag: '', blueTag: 'Bybit', greyTag: '', publicTag: '' },
    { TRONSCAN_API_KEY: 'fixture-secret' },
  );
  const feed = await tron('tron', 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn');
  assert(!JSON.stringify(feed).includes('fixture-secret'));
  assert.equal(feed.sources[1].findings[0].kind, 'label');
});

test('provider failures, missing keys and unsupported networks remain explicit', async () => {
  let requests = 0;
  const collect = createScannerCollector(async () => {
    requests++;
    throw Error('secret upstream error');
  }, {});
  const eth = await collect('ethereum', address);
  assert(eth.sources.filter((s) => s.id !== 'chainalysis').every((s) => s.status === 'unavailable'));
  assert(!JSON.stringify(eth).includes('secret'));
  const tron = await collect('tron', 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn');
  assert.equal(tron.sources[1].status, 'not_configured');
  const before = requests;
  for (const [network, value] of [
    ['bitcoin', '1BoatSLRHtKNngkdXEeobR76b53LETtpyT'],
    ['solana', 'So11111111111111111111111111111111111111112'],
    ['ton', 'EQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74p4q2'],
  ]) {
    assert.equal((await collect(network, value)).sources[0].status, 'unsupported');
    await assert.rejects(collect(network, 'address'));
  }
  assert.equal(requests, before);
  await assert.rejects(collect('ethereum', 'https://127.0.0.1/'));
  await assert.rejects(collect('__proto__', address));
});

test('desktop and bot share decisions and explanations; strong scanner flags on the address are high risk', async () => {
  const collect = createScannerCollector(
    async (url) =>
      url.includes('goplus')
        ? { ...go(), result: { ...go().result, phishing_activities: '1' } }
        : { hash: address, is_scam: false },
    {},
  );
  const feed = await collect('ethereum', address);
  const review = buildAMLReview('ethereum', address, bundle, feed);
  const bot = amlReport('ethereum', address, { ...bundle, scannerEvidence: feed });
  assert.deepEqual(bot.rating, review.rating);
  assert.equal(review.rating.color, 'red');
  assert.equal(review.rating.reason, 'high_risk_signals');
  assert.equal(review.rating.level, 'high');
  assert.equal(review.report.riskScore, null);
  assert(amlExplanation(review, 'ru')[0].includes('высокого риска'));
  assert(amlExplanation(review, 'zh')[0].includes('高风险'));
  const text = amlText('ethereum', address, { ...bundle, scannerEvidence: feed });
  assert.match(text, /Why this result/);
  assert.match(text, /GoPlus/);
  assert.match(text, /phishing activities/);
  const pdf = amlReportData({
    ...review.report,
    rating: review.rating,
    scannerEvidence: feed,
    explanation: amlExplanation(review),
  });
  assert(JSON.stringify(pdf).includes('phishing activities'));
  assert(JSON.stringify(pdf).includes(feed.sources[0].checkedAt));
});

test('malformed, mismatched, unsafe links and expired scanner data cannot produce a green result', async () => {
  const collect = createScannerCollector(
    async (url) => (url.includes('goplus') ? go() : { hash: address, is_scam: false }),
    {},
  );
  const feed = await collect('ethereum', address);
  assert(!validScannerFeed({ ...feed, address: peer }, 'ethereum', address));
  assert(
    !validScannerFeed({ ...feed, sources: [{ ...feed.sources[0], url: 'javascript:alert(1)' }] }, 'ethereum', address),
  );
  assert(
    !validScannerFeed(
      { ...feed, sources: [{ ...feed.sources[0], findings: [{ kind: 'risk', label: {}, code: 'bad' }] }] },
      'ethereum',
      address,
    ),
  );
  const stale = { ...feed, checkedAt: '2020-01-01T00:00:00Z' };
  assert.equal(buildAMLReview('ethereum', address, bundle, stale).rating.color, 'yellow');
  assert.equal(buildAMLReview('ethereum', address, bundle).rating.color, 'yellow');
});

test('AML route rejects invalid inputs before any provider calls and returns explicit unsupported coverage', async () => {
  for (const query of ['network=ethereum&q=invalid', 'network=bad&q=' + address]) {
    const response = await localExplorer(new Request('http://localhost/api/explorer?action=aml-address&' + query));
    assert.equal(response.status, 400);
  }
  const response = await localExplorer(
    new Request(
      'http://localhost/api/explorer?action=aml-address&network=bitcoin&q=1BoatSLRHtKNngkdXEeobR76b53LETtpyT',
    ),
  );
  const feed = await response.json();
  assert.equal(feed.sources[0].status, 'unsupported');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('green requires fresh complete sources; counterparty sanctions are high risk and direct sanctions are critical', async () => {
  const now = new Date().toISOString();
  const snapshot = {
    ...ofac,
    retrievedAt: now,
    records: ofac.records.filter((r) => ![address, peer].includes(r.address.toLowerCase())),
  };
  const feed = { ofac: snapshot, additional: additional.map((s) => ({ ...s, retrievedAt: now })) };
  await refreshAML(async () => feed, true);
  const collect = createScannerCollector(
    async (url) => (url.includes('goplus') ? go() : { hash: address, is_scam: false, name: 'Exchange label' }),
    {},
  );
  const scanners = await collect('ethereum', address);
  assert.equal(buildAMLReview('ethereum', address, bundle, scanners).rating.color, 'green');
  for (const sources of [
    [scanners.sources[0]],
    [scanners.sources[0], scanners.sources[0]],
    [{ ...scanners.sources[0], checks: 1, totalChecks: 1 }, scanners.sources[1]],
    [{ ...scanners.sources[0], url: scanners.sources[1].url }, scanners.sources[1]],
  ]) {
    assert.equal(buildAMLReview('ethereum', address, bundle, { ...scanners, sources }).rating.color, 'yellow');
  }
  const staleSource = {
    ...scanners,
    sources: scanners.sources.map((s) => ({ ...s, checkedAt: '2020-01-01T00:00:00Z' })),
  };
  assert.equal(buildAMLReview('ethereum', address, bundle, staleSource).rating.color, 'yellow');
  const emptyChecks = { ...scanners, sources: scanners.sources.map((s) => ({ ...s, checks: 0, totalChecks: 0 })) };
  assert.equal(buildAMLReview('ethereum', address, bundle, emptyChecks).rating.color, 'yellow');
  await refreshAML(
    async () => ({
      ...feed,
      ofac: {
        ...snapshot,
        records: [
          ...snapshot.records,
          { address: peer, uid: '123', currency: 'ETH', entity: 'Test fixture', programs: [] },
        ],
      },
    }),
    true,
  );
  {
    const r = buildAMLReview('ethereum', address, bundle, scanners);
    assert.equal(r.rating.color, 'red');
    assert.equal(r.rating.reason, 'high_risk_signals');
    // the only received ETH came from the sanctioned peer: majority exposure is critical
    assert.equal(r.rating.level, 'critical');
    assert(r.risk.signals.some((s) => s.code === 'majority_sanctioned_funds'));
    assert.equal(r.risk.exposure[0].sanctionedInShare, 100);
  }
  await refreshAML(
    async () => ({
      ...feed,
      ofac: {
        ...snapshot,
        records: [...snapshot.records, { address, uid: '123', currency: 'ETH', entity: 'Test fixture', programs: [] }],
      },
    }),
    true,
  );
  {
    const r = buildAMLReview('ethereum', address, bundle, scanners);
    assert.equal(r.rating.color, 'red');
    assert.equal(r.rating.reason, 'direct_sanctions_match');
    assert.equal(r.rating.level, 'critical');
  }
});

test('Blockscout credentials only go to its fixed API host and never enter evidence links', async () => {
  const urls = [];
  const collect = createScannerCollector(
    async (url) => {
      urls.push(url);
      return url.includes('goplus') ? go() : { hash: address, is_scam: false };
    },
    { BLOCKSCOUT_API_KEY: 'fixture-key' },
  );
  const feed = await collect('ethereum', address);
  const privateURL = new URL(urls.find((url) => url.includes('fixture-key')));
  assert.equal(privateURL.hostname, 'api.blockscout.com');
  assert.equal(privateURL.pathname, '/1/api/v2/addresses/' + address);
  assert(!JSON.stringify(feed).includes('fixture-key'));
});

test('stablecoin issuer blacklists report USDT and USDC freezes with exact contract calls', async () => {
  const calls = [];
  const collect = createScannerCollector(async (url, headers, body) => {
    if (!body) return url.includes('goplus') ? go() : { hash: address, is_scam: false, public_tags: [] };
    calls.push({ url, body });
    const usdt = body.params[0].to === '0xdAC17F958D2ee523a2206206994597C13D831ec7';
    return { jsonrpc: '2.0', id: 1, result: '0x' + (usdt ? '1' : '0').padStart(64, '0') };
  }, {});
  const feed = await collect('ethereum', address);
  const source = feed.sources.find((s) => s.id === 'stablecoin');
  assert.equal(source.status, 'ok');
  assert.equal(source.checks, 2);
  assert.deepEqual(
    calls.map((c) => c.body.params[0].data),
    ['0xe47d6060' + address.slice(2).padStart(64, '0'), '0xfe575a87' + address.slice(2).padStart(64, '0')],
  );
  assert.deepEqual(
    source.findings.map((f) => f.code),
    ['usdt_frozen'],
  );
  assert(validScannerFeed(feed, 'ethereum', address));
  const review = buildAMLReview('ethereum', address, bundle, feed);
  assert(review.risk.signals.some((s) => s.code === 'scanner_usdt_frozen' && s.severity === 'high'));
});

test('TRON USDT blacklist uses the account hex and a failed call stays a non-essential gap', async () => {
  const tronAddress = 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn';
  assert.match(tronAccountHex(tronAddress), /^[0-9a-f]{40}$/);
  let request;
  const collect = createScannerCollector(async (url, headers, body) => {
    if (!body) return url.includes('goplus') ? go() : { redTag: '', blueTag: '', greyTag: '', publicTag: '' };
    request = { url, body };
    return { result: { result: true }, constant_result: ['0'.repeat(64)] };
  }, {});
  const feed = await collect('tron', tronAddress);
  assert.equal(request.url, 'https://api.trongrid.io/wallet/triggerconstantcontract');
  assert.equal(request.body.function_selector, 'isBlackListed(address)');
  assert.equal(request.body.parameter, tronAccountHex(tronAddress).padStart(64, '0'));
  assert.equal(feed.sources.find((s) => s.id === 'stablecoin').findings.length, 0);

  const failing = createScannerCollector(async (url, headers, body) => {
    if (body) throw Error('rpc down');
    return url.includes('goplus') ? go() : { hash: address, is_scam: false, public_tags: [] };
  }, {});
  const partial = await failing('base', address);
  assert.equal(partial.sources.find((s) => s.id === 'stablecoin').status, 'unavailable');
  const review = buildAMLReview('base', address, bundle, partial);
  const gap = review.risk.gaps.find((g) => g.code === 'stablecoin_incomplete');
  assert(gap && !gap.essential);
  assert(!review.risk.gaps.some((g) => g.code === 'scanners_incomplete'));
});

test('parseBlacklistCall rejects malformed answers instead of reporting clean', () => {
  assert.equal(parseBlacklistCall({ result: '0x' + '0'.repeat(63) + '1' }, false), true);
  assert.throws(() => parseBlacklistCall({ result: '0x' }, false));
  assert.throws(() => parseBlacklistCall({ error: { message: 'x' } }, false));
  assert.throws(() => parseBlacklistCall({ result: { result: false } }, true));
});

test('a rate-limited stablecoin check is retried once before it counts as unavailable', async () => {
  let calls = 0;
  const collect = createScannerCollector(
    async (url, headers, body) => {
      if (!body) return url.includes('goplus') ? go() : { redTag: '', blueTag: '', greyTag: '', publicTag: '' };
      if (++calls === 1) throw Error('HTTP 429');
      return { result: { result: true }, constant_result: ['0'.repeat(63) + '1'] };
    },
    {},
    { retryDelayMs: 1 },
  );
  const feed = await collect('tron', 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn');
  const source = feed.sources.find((s) => s.id === 'stablecoin');
  assert.equal(calls, 2);
  assert.equal(source.status, 'ok');
  assert.deepEqual(
    source.findings.map((f) => f.code),
    ['usdt_frozen'],
  );
});

test('a TRON wallet without a TRONSCAN key is not left in "risk unknown" for that reason alone', () => {
  const tronAddress = 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn',
    peerAddress = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
    now = new Date().toISOString();
  const feed = {
    network: 'tron',
    address: tronAddress,
    checkedAt: now,
    sources: [
      {
        id: 'goplus',
        name: 'GoPlus Security',
        url: 'https://api.gopluslabs.io/api/v1/address_security/' + tronAddress,
        status: 'ok',
        checkedAt: now,
        checks: securityFlags.length + 1,
        totalChecks: securityFlags.length + 1,
        findings: [],
      },
      {
        id: 'tronscan',
        name: 'TRONSCAN',
        url: 'https://tronscan.org/#/address/' + tronAddress,
        status: 'not_configured',
        checkedAt: null,
        checks: 0,
        totalChecks: 0,
        findings: [],
      },
    ],
  };
  const review = buildAMLReview(
    'tron',
    tronAddress,
    {
      transfers: [
        { id: '1', hash: 'h', from: peerAddress, to: tronAddress, amount: '1', asset: 'native', symbol: 'TRX' },
      ],
    },
    feed,
  );
  assert(!review.risk.gaps.some((g) => g.code === 'scanners_incomplete'));
  const gap = review.risk.gaps.find((g) => g.code === 'tronscan_not_configured');
  assert(gap && !gap.essential);
});
