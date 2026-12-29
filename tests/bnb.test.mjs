import test from 'node:test';
import assert from 'node:assert/strict';
import { localExplorer } from '../app/api/explorer/route.ts';
import { portfolio } from '../server/research.mjs';
import { mixerLabel } from '../lib/mixers.ts';
import { screenSanctions } from '../lib/sanctions.ts';
import { buildAMLReview } from '../lib/aml-review.ts';
import { createScannerCollector } from '../lib/aml-scanners.ts';
import { securityFlags } from '../lib/aml-scanner-types.ts';
import { networks, evm } from '../bot/networks.mjs';
import { networkUnits } from '../lib/workspace-ux.ts';
import { largeTransferRules } from '../lib/large-transfers.ts';
import { chains } from '../components/explorer/chains.ts';

const wallet = '0x' + 'a'.repeat(40),
  other = '0x' + 'b'.repeat(40),
  usdt = '0x55d398326f99059ff775485246999027b3197955',
  topic = (a) => '0x' + a.slice(2).padStart(64, '0');
const original = globalThis.fetch,
  key = process.env.ALCHEMY_API_KEY;
test.afterEach(() => {
  globalThis.fetch = original;
  if (key === undefined) delete process.env.ALCHEMY_API_KEY;
  else process.env.ALCHEMY_API_KEY = key;
});
const node = (calls) => async (url, init) => {
  const { method, params } = JSON.parse(init.body);
  calls.push({ host: new URL(url).hostname, method, params });
  const result = {
    eth_getBalance: '0xde0b6b3a7640000',
    eth_getCode: '0x',
    eth_blockNumber: '0x100000',
    eth_call: '0x' + (5n * 10n ** 18n).toString(16).padStart(64, '0'),
    eth_getLogs:
      params[0]?.topics?.[1] === topic(wallet)
        ? [
            {
              address: usdt,
              topics: ['0xddf2', topic(wallet), topic(other)],
              data: '0x' + (25n * 10n ** 17n).toString(16),
              blockNumber: '0xfffff',
              blockTimestamp: '0x6950a000',
              transactionHash: '0x' + 'c'.repeat(64),
              logIndex: '0x1',
            },
          ]
        : [],
  }[method];
  return Response.json({ jsonrpc: '2.0', id: 1, result });
};
const load = async (action, q) =>
  (await localExplorer(new Request(`http://local/api/explorer?network=bnb&action=${action}&q=${q}`))).json();

test('BNB wallet without a key: named-token log query, dated transfer and an honest limit', async () => {
  delete process.env.ALCHEMY_API_KEY;
  const calls = [];
  globalThis.fetch = node(calls);
  const d = await load('address', wallet);
  assert.equal(d.data.coin_balance, '1000000000000000000');
  assert.equal(d.transfers.length, 1);
  assert.equal(d.transfers[0].amount.replace(/\.?0+$/, ''), '2.5');
  assert.equal(d.transfers[0].symbol, 'USDT');
  assert.equal(d.transactions[0].timestamp, new Date(0x6950a000 * 1000).toISOString());
  assert.match(d.warnings.join(' '), /ALCHEMY_API_KEY/);
  const logs = calls.filter((c) => c.method === 'eth_getLogs');
  assert.equal(logs.length, 2);
  assert(logs.every((c) => c.params[0].address.includes(usdt) && c.host === 'bsc-rpc.publicnode.com'));
});

test('BNB wallet with a key uses Alchemy history and never asks for unsupported internal transfers', async () => {
  process.env.ALCHEMY_API_KEY = 'fixture-key';
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const { method, params } = JSON.parse(init.body);
    calls.push({ host: new URL(url).hostname, method, params });
    const result = method === 'alchemy_getAssetTransfers' ? { transfers: [] } : method === 'eth_getCode' ? '0x' : '0x1';
    return Response.json({ jsonrpc: '2.0', id: 1, result });
  };
  const d = await load('address', '0x' + 'd'.repeat(40));
  assert.equal(d.source_name, 'Alchemy Transfers API');
  assert(calls.every((c) => c.host === 'bnb-mainnet.g.alchemy.com'));
  const history = calls.filter((c) => c.method === 'alchemy_getAssetTransfers');
  assert.equal(history.length, 2);
  assert(history.every((c) => !c.params[0].category.includes('internal')));
});

test('BNB portfolio without a key reads the major tokens and is marked partial', async () => {
  delete process.env.ALCHEMY_API_KEY;
  globalThis.fetch = node([]);
  const d = await (
    await portfolio('bnb', wallet, async (n, action) =>
      action === 'balance' ? { data: { coin_balance: '1000000000000000000' } } : { price: 500 },
    )
  ).json();
  assert.equal(d.assets[0].symbol, 'BNB');
  assert.equal(d.assets[0].usd, 500);
  assert.equal(d.assets.length, 11);
  assert.equal(d.partial, true);
});

test('BNB AML: GoPlus chain 56 is enough for scanner coverage; mixers and OFAC keys match', async () => {
  const urls = [];
  const feed = await createScannerCollector(async (url) => {
    urls.push(url);
    return {
      code: 1,
      result: { ...Object.fromEntries(securityFlags.map((f) => [f, '0'])), number_of_malicious_contracts_created: '0' },
    };
  }, {})('bnb', wallet);
  assert.deepEqual(
    feed.sources.map((s) => s.id),
    ['goplus', 'chainalysis'],
  );
  assert.match(urls[0], /chain_id=56$/);
  const pool = '0xd47438c816c9e7f2e2888e060936a499af9582b3';
  assert.equal(mixerLabel('bnb', pool), 'Tornado Cash 1 BNB pool');
  const review = buildAMLReview(
    'bnb',
    wallet,
    { transfers: [{ id: 'm', hash: 'm', from: pool, to: wallet, amount: '1', asset: 'native', symbol: 'BNB' }] },
    feed,
  );
  assert(!review.risk.gaps.some((g) => g.code === 'scanners_incomplete'));
  assert(review.risk.signals.some((s) => s.code === 'mixer_counterparty'));
  const listed = screenSanctions('bnb', '0x53b6936513e738f44FB50d2b9476730C0Ab3Bfc1');
  assert.equal(listed.matches[0].scope, 'same_key');
});

test('every network known to the interface is known to the bot, units and large transfers', () => {
  const ids = chains.map((c) => c.id).sort();
  assert(ids.includes('bnb'));
  for (const known of [networks, networkUnits, largeTransferRules]) assert.deepEqual(Object.keys(known).sort(), ids);
  assert(evm.includes('bnb'));
});
