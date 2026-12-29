import test from 'node:test';
import assert from 'node:assert/strict';
import { localExplorer } from '../app/api/explorer/route.ts';
import { bitcoinDateHistory } from '../lib/explorer/bitcoin.ts';
import { candidates, extractAddresses } from '../bot/networks.mjs';
import { screenSanctions } from '../lib/sanctions.ts';
import { addressFamily } from '../lib/address-normalize.ts';
import { validAddress } from '../lib/explorer/shared.ts';
import { walletIdentity } from '../lib/wallet-address.ts';

const wallet = 'ltc1q4jx0a0m6xs3a0s0lg8sgv26ncv705yarlx4660',
  sender = 'LQLZNupX8LJ6dk4MX28KDQHr1K6A8Gpz3H',
  pool = 'ltc1g7q3nl8hm5v39nsrq3d437u6zs5v9sdlu7g9q7ll4nt3t4efue5hqe9jrzw',
  status = { confirmed: true, block_time: 1798000000, block_height: 3238000 };
const out = (address, value, script = '0014' + '1'.repeat(40)) => ({
  scriptpubkey: script,
  scriptpubkey_address: address,
  value,
});
const payment = {
  txid: 'a'.repeat(64),
  status,
  fee: 200,
  vin: [{ prevout: out(sender, 300) }],
  vout: [out(wallet, 250000000)],
};
// The last transaction of a block: carries the private pool forward and pays withdrawals out of it.
const carry = {
  txid: 'b'.repeat(64),
  status,
  fee: 0,
  vin: [
    { prevout: out(pool + 'x', 48830350306456, '5820' + 'c'.repeat(64)) },
    { prevout: out('ltc1pdeposit', 5, '5920' + 'd'.repeat(64)) },
  ],
  vout: [out(pool, 48829880905251, '5820' + 'e'.repeat(64)), out(wallet, 370513023)],
};
const original = globalThis.fetch;
test.afterEach(() => (globalThis.fetch = original));

test('Litecoin wallet: LTC amounts, and the private pool balance is never a payment', async () => {
  const hosts = new Set();
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    hosts.add(u.hostname);
    if (u.pathname.endsWith('/address/' + wallet))
      return Response.json({
        chain_stats: { funded_txo_sum: 700000000, spent_txo_sum: 0 },
        mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 },
      });
    return Response.json(u.pathname.includes('/chain/') ? [] : [payment, carry]);
  };
  const d = await (
    await localExplorer(new Request(`http://x/api/explorer?network=litecoin&action=address&q=${wallet.toUpperCase()}`))
  ).json();
  assert.deepEqual([...hosts], ['litecoinspace.org']);
  assert.equal(d.canonical_address, wallet);
  assert.equal(d.data.coin_balance, 700000000);
  assert.deepEqual(
    d.transfers.map((t) => [t.symbol, Number(t.amount), t.from]),
    [
      ['LTC', 2.5, sender],
      ['LTC', 3.70513023, pool + 'x'],
    ],
  );
  assert.equal(d.transactions[1].value, 370513023);
  assert.equal(d.transactions[1].method, 'MWEB');
  assert.equal(d.transfers[1].co_inputs, undefined, 'other deposits in the block are not counterparties');
  assert.equal(d.source_name, 'litecoinspace.org');
});

test('Litecoin date history reads its own source and skips the pool balance', async () => {
  const urls = [];
  const d = await bitcoinDateHistory(
    1797990000000,
    1798010000000,
    wallet,
    async (url) => {
      urls.push(url);
      return urls.length === 1 ? [carry] : [];
    },
    'litecoin',
  );
  assert(urls.every((u) => u.startsWith('https://litecoinspace.org/')));
  assert.equal(d.transactions[0].value, 370513023);
});

test('Litecoin addresses are told apart from Bitcoin and checked', () => {
  for (const a of [wallet, sender, 'M8yFL6SFC6TreATegTyuSYkDfDRbisdpT3']) {
    assert.deepEqual(candidates(a), ['litecoin'], a);
    assert.equal(addressFamily(a), 'litecoin');
    assert(validAddress('litecoin', a));
    assert(!validAddress('bitcoin', a));
  }
  assert.deepEqual(candidates(wallet.slice(0, -1) + 'q'), []);
  assert.deepEqual(candidates(sender.slice(0, -1) + 'J'), []);
  assert.deepEqual(candidates('bc1qk0yz3c3f0cemfxzd7lznm00n5gwf436x2rmjkw'), ['bitcoin']);
  assert(!validAddress('litecoin', '1BoatSLRHtKNngkdXEeobR76b53LETtpyT'));
  assert.deepEqual(extractAddresses('send to ' + wallet), [wallet]);
  assert.equal(walletIdentity('litecoin', wallet.toUpperCase()), wallet);
});

test('OFAC Litecoin records match on Litecoin', () => {
  const r = screenSanctions('litecoin', 'M8yFL6SFC6TreATegTyuSYkDfDRbisdpT3');
  assert.equal(r.matches[0].scope, 'network_match');
  assert.equal(screenSanctions('litecoin', wallet).matches.length, 0);
});
