import test from 'node:test';
import assert from 'node:assert/strict';
import { screenSanctions } from '../lib/sanctions.ts';
import { canonicalAddress, tonRaw, addressFamily } from '../lib/address-normalize.ts';
import { analyzeAML } from '../lib/aml.ts';
import { buildAMLReview } from '../lib/aml-review.ts';
import { runDeepCheck, priorityCounterparties } from '../lib/aml-deep.ts';
import { refreshAML } from '../lib/aml-refresh.ts';
import { mixerLabel } from '../lib/mixers.ts';
import ofac from '../lib/ofac-snapshot.json' with { type: 'json' };
import additional from '../lib/aml-additional.json' with { type: 'json' };

const now = Date.now(),
  iso = new Date(now).toISOString();
const fixture = (records) => ({ ...ofac, retrievedAt: iso, records });
const tronUSDT = 'TXTESTusdt1111111111111111111111aa'.slice(0, 34);
const tronRecord = {
  address: 'TQ5NMqJjhpQGK7YJbESKtNCo86PJ89ujio',
  currency: 'USDT',
  entity: 'TEST USDT',
  uid: '9001',
  programs: ['TEST'],
};
const btcRecord = {
  address: 'bc1qv7k70u2zynvem59u88ctdlaw7hc735d8xep9rq',
  currency: 'XBT',
  entity: 'TEST BTC',
  uid: '9002',
  programs: ['TEST'],
};
const evmRecord = {
  address: '0x' + 'a'.repeat(40),
  currency: 'USDT',
  entity: 'TEST EVM',
  uid: '9003',
  programs: ['TEST'],
};

test('USDT records on Tron and EVM are scoped by address format, not dropped as unconfirmed', () => {
  const data = fixture([tronRecord, evmRecord]);
  assert.equal(screenSanctions('tron', tronRecord.address, data, now).matches[0].scope, 'network_match');
  assert.equal(screenSanctions('ethereum', evmRecord.address, data, now).matches[0].scope, 'network_match');
  assert.equal(screenSanctions('base', evmRecord.address, data, now).matches[0].scope, 'same_key');
  assert(screenSanctions('tron', 'x', data, now).coveredRecords >= 1);
  void tronUSDT;
});

test('a listed address is still a match when the snapshot is stale', () => {
  const data = fixture([btcRecord]);
  const result = screenSanctions('bitcoin', btcRecord.address, data, now + 5 * 86400000);
  assert.equal(result.status, 'match');
  assert.equal(result.fresh, false);
  assert.equal(result.ageHours, 120);
});

test('bech32 and TON encodings fold to one canonical address', () => {
  assert.equal(
    screenSanctions('bitcoin', btcRecord.address.toUpperCase(), fixture([btcRecord]), now).matches.length,
    1,
  );
  const friendly = 'EQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74p4q2';
  assert.equal(tonRaw(friendly), '0:ed1691307050047117b998b561d8de82d31fbf84910ced6eb5fc92e7485ef8a7');
  assert.equal(
    canonicalAddress(friendly),
    canonicalAddress('0:ED1691307050047117B998B561D8DE82D31FBF84910CED6EB5FC92E7485EF8A7'),
  );
  assert.equal(tonRaw(friendly.slice(0, -1) + 'A'), null, 'checksum is verified');
  assert.equal(addressFamily('1BoatSLRHtKNngkdXEeobR76b53LETtpyT'), 'bitcoin');
  assert.equal(addressFamily(tronRecord.address), 'tron');
});

test('multi-input UTXO transfers count every co-input as a counterparty', () => {
  const root = 'bc1qroot0000000000000000000000000000000000';
  const r = analyzeAML('bitcoin', root, [
    {
      id: 'a:0',
      hash: 'a',
      from: '1InputA',
      to: root,
      amount: '0.5',
      asset: 'native',
      symbol: 'BTC',
      co_inputs: ['1InputA', '1InputB', '1InputC'],
    },
    {
      id: 'b:1',
      hash: 'b',
      from: root,
      to: '1Payee',
      amount: '0.2',
      asset: 'native',
      symbol: 'BTC',
      co_inputs: [root, '1Other'],
    },
    {
      id: 'b:0',
      hash: 'b',
      from: root,
      to: root,
      amount: '0.1',
      asset: 'native',
      symbol: 'BTC',
      co_inputs: [root, '1Other'],
    },
  ]);
  assert.equal(r.transferCount, 3);
  assert.equal(r.multiInputTransfers, 3);
  assert.deepEqual(r.counterparties.map((p) => p.address).sort(), ['1InputA', '1InputB', '1InputC', '1Payee']);
  assert.equal(r.flows.length, 2);
  assert.equal(r.flows[0].peers.length, 3);
});

test('exposure is computed per asset and never adds different assets together', async () => {
  const root = '0x' + '1'.repeat(40),
    bad = '0x' + 'b'.repeat(40),
    good = '0x' + 'c'.repeat(40);
  await refreshAML(
    async () => ({
      ofac: fixture([{ address: bad, currency: 'ETH', entity: 'TEST', uid: '1', programs: [] }]),
      additional: additional.map((s) => ({ ...s, retrievedAt: iso })),
    }),
    true,
  );
  const bundle = {
    transfers: [
      { id: '1', hash: '1', from: bad, to: root, amount: '1', asset: 'native', symbol: 'ETH' },
      { id: '2', hash: '2', from: good, to: root, amount: '9', asset: 'native', symbol: 'ETH' },
      { id: '3', hash: '3', from: good, to: root, amount: '1000', asset: '0xusdt', symbol: 'USDT' },
    ],
  };
  const review = buildAMLReview('ethereum', root, bundle);
  const eth = review.risk.exposure.find((e) => e.symbol === 'ETH'),
    usdt = review.risk.exposure.find((e) => e.symbol === 'USDT');
  assert.equal(eth.sanctionedInShare, 10);
  assert.equal(usdt.sanctionedInShare, 0);
  assert.equal(review.rating.level, 'high');
  assert.equal(review.rating.color, 'red');
  assert(review.risk.signals.some((s) => s.code === 'sanctions_counterparty'));
  assert(!review.risk.signals.some((s) => s.code === 'majority_sanctioned_funds'));
});

test('coverage gaps lower confidence; Bitcoin can reach green without unsupported scanners', async () => {
  const root = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT',
    peer = '1CounterpartyAddressXXXXXXXXXXXXXX';
  await refreshAML(
    async () => ({ ofac: fixture(ofac.records), additional: additional.map((s) => ({ ...s, retrievedAt: iso })) }),
    true,
  );
  const bundle = {
    transfers: [{ id: '1', hash: '1', from: peer, to: root, amount: '1', asset: 'native', symbol: 'BTC' }],
  };
  const shallow = buildAMLReview('bitcoin', root, bundle);
  assert.equal(shallow.rating.color, 'green');
  assert.equal(shallow.rating.confidence, 'medium');
  assert(shallow.risk.gaps.some((g) => g.code === 'deep_check_pending' && !g.essential));
  const loading = buildAMLReview('bitcoin', root, { ...bundle, history_loading: true });
  assert.equal(loading.rating.color, 'yellow');
  assert.equal(loading.rating.level, 'unknown');
  assert.equal(loading.rating.confidence, 'low');
  const ton = buildAMLReview('ton', 'EQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74p4q2', { transfers: [] });
  assert(ton.risk.gaps.some((g) => g.code === 'sanctions_no_coverage'));
  assert.equal(ton.rating.color, 'yellow');
});

test('deep check scans top counterparties and flags sanctioned second-hop addresses', async () => {
  const root = '0x' + '1'.repeat(40),
    peer = '0x' + '2'.repeat(40),
    hop = '0x' + 'd'.repeat(40);
  await refreshAML(
    async () => ({
      ofac: fixture([{ address: hop, currency: 'ETH', entity: 'SECOND HOP', uid: '7', programs: [] }]),
      additional: additional.map((s) => ({ ...s, retrievedAt: iso })),
    }),
    true,
  );
  const bundle = {
    transfers: [{ id: '1', hash: '1', from: peer, to: root, amount: '1', asset: 'native', symbol: 'ETH' }],
  };
  const report = analyzeAML('ethereum', root, bundle.transfers);
  assert.deepEqual(priorityCounterparties(report), [peer]);
  const calls = [];
  const deep = await runDeepCheck({
    network: 'ethereum',
    address: root,
    report,
    fetchJSON: async (path) => {
      calls.push(path);
      const q = new URLSearchParams(path.split('?')[1]);
      if (q.get('action') === 'aml-address')
        return {
          network: 'ethereum',
          address: peer,
          checkedAt: iso,
          sources: [
            {
              id: 'goplus',
              name: 'GoPlus Security',
              url: 'https://api.gopluslabs.io/x',
              status: 'ok',
              checkedAt: iso,
              checks: 18,
              totalChecks: 18,
              findings: [{ code: 'sanctioned', label: 'sanctioned', kind: 'risk' }],
            },
          ],
        };
      return {
        transfers: [
          { id: 'h', hash: 'h', from: hop, to: peer, amount: '5', asset: 'native', symbol: 'ETH' },
          { id: 'r', hash: 'r', from: peer, to: root, amount: '1', asset: 'native', symbol: 'ETH' },
        ],
      };
    },
  });
  assert.equal(calls.length, 2);
  assert.equal(deep.running, false);
  assert.equal(deep.secondHop[0].flagged[0].kind, 'sanctions');
  const review = buildAMLReview('ethereum', root, bundle, null, deep);
  assert(review.risk.signals.some((s) => s.code === 'sanctions_second_hop' && s.severity === 'medium'));
  const scanSignal = review.risk.signals.find((s) => s.code === 'counterparty_scanner_sanctioned');
  assert.equal(scanSignal.severity, 'high', 'counterparty flags are capped at high');
  assert.equal(review.risk.exposure[0].sanctionedInShare, 100);
  assert.equal(review.rating.level, 'critical');
  assert(!review.risk.gaps.some((g) => g.code === 'deep_check_pending'));
});

test('direct and second-hop interaction with a Tornado Cash pool is flagged as a mixer, not sanctions', async () => {
  const root = '0x' + '1'.repeat(40),
    peer = '0x' + '2'.repeat(40),
    pool = '0x12D66f87A04A9E220743712cE6d9bB1B5616B8Fc';
  assert.equal(mixerLabel('ethereum', pool), 'Tornado Cash 0.1 ETH pool');
  assert.equal(mixerLabel('bitcoin', pool), null);
  const transfers = [
    { id: 'm', hash: 'm', from: pool, to: root, amount: '10', asset: 'native', symbol: 'ETH' },
    { id: 'p', hash: 'p', from: peer, to: root, amount: '1', asset: 'native', symbol: 'ETH' },
  ];
  const review = buildAMLReview('ethereum', root, { transfers }, null);
  const signal = review.risk.signals.find((s) => s.code === 'mixer_counterparty');
  assert.equal(signal?.severity, 'high');
  assert.equal(signal.address.toLowerCase(), pool.toLowerCase());
  assert(!review.risk.signals.some((s) => s.code.startsWith('sanctions')));

  const report = analyzeAML('ethereum', root, [transfers[1]]);
  const deep = await runDeepCheck({
    network: 'ethereum',
    address: root,
    report,
    fetchJSON: async (path) =>
      new URLSearchParams(path.split('?')[1]).get('action') === 'aml-address'
        ? null
        : { transfers: [{ id: 'h', hash: 'h', from: pool, to: peer, amount: '5', asset: 'native', symbol: 'ETH' }] },
  });
  assert.equal(deep.secondHop[0].flagged[0].kind, 'mixer');
  const withHop = buildAMLReview('ethereum', root, { transfers: [transfers[1]] }, null, deep);
  assert.equal(withHop.risk.signals.find((s) => s.code === 'mixer_second_hop')?.severity, 'medium');
});
