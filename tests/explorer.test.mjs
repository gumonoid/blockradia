import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../app/api/explorer/route.ts';
const fetchOriginal = globalThis.fetch;
const address = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
  other = 'TCEEJKaAT4mF3AsjqwUUHmHvosq67x3FTz';
const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (input, init) => {
  const u = String(input);
  if (u.includes('coins.llama.fi/prices/current'))
    return json({ coins: { 'coingecko:ethereum': { price: 2345.67, timestamp: 1793290000 } } });
  if (u.includes('coins.llama.fi/chart')) return new Response('Unavailable', { status: 500 });
  if (u.includes('/wallet/getaccount')) return json({ address, balance: 123000000 });
  if (u.includes('/transactions/trc20'))
    return json({
      data: [
        {
          type: 'Transfer',
          transaction_id: 'b'.repeat(64),
          from: other,
          to: address,
          value: '1250000',
          block_timestamp: 1793290000000,
          token_info: { decimals: 6, symbol: 'USDT', address: 'token1' },
        },
        {
          type: 'Transfer',
          transaction_id: 'c'.repeat(64),
          from: other,
          to: address,
          value: '99999999999999999',
          token_info: { address: 'unknown' },
        },
      ],
    });
  if (u.includes('api.trongrid.io/v1'))
    return json({
      data: [
        {
          txID: 'a'.repeat(64),
          ret: [{ contractRet: 'SUCCESS' }],
          block_timestamp: 1793290000000,
          raw_data: {
            contract: [
              {
                type: 'TransferContract',
                parameter: { value: { owner_address: address, to_address: other, amount: 2500000 } },
              },
            ],
          },
        },
      ],
    });
  if (u.includes('toncenter.com/api/v3/accountStates'))
    return json({ accounts: [{ address: '0:' + '0'.repeat(64), balance: '3000000000', status: 'active' }] });
  if (u.includes('toncenter.com/api/v3/transactions'))
    return json({
      transactions: [
        {
          hash: 'ton-hash',
          account: '0:' + '0'.repeat(64),
          now: 1793290000,
          mc_block_seqno: 123,
          description: { aborted: false },
          in_msg: {
            hash: 'message-id',
            source: '0:' + '1'.repeat(64),
            destination: '0:' + '0'.repeat(64),
            value: '500000000',
          },
          out_msgs: [],
        },
      ],
    });
  throw Error('Unexpected network request: ' + u);
};
const call = async (network, action, q) => {
  const r = await GET(
    new Request('http://local/api/explorer?' + new URLSearchParams({ network, action, ...(q ? { q } : {}) })),
  );
  return { status: r.status, data: await r.json() };
};
test('invalid network and malformed address fail before contacting providers', async () => {
  assert.equal((await call('unknown', 'overview')).status, 400);
  assert.equal((await call('tron', 'address', 'bad')).status, 400);
});
test('price is returned even when historical chart source fails', async () => {
  const { status, data } = await call('ethereum', 'market');
  assert.equal(status, 200);
  assert.equal(data.price, 2345.67);
  assert.deepEqual(data.chart, []);
});
test('TRON native and token amounts use provider decimals; unknown precision is not invented', async () => {
  const { status, data } = await call('tron', 'address', address);
  assert.equal(status, 200);
  assert.equal(data.transfers.length, 2);
  assert.equal(data.transfers.find((t) => t.symbol === 'TRX').amount, '2.500000');
  assert.equal(data.transfers.find((t) => t.symbol === 'USDT').amount, '1.250000');
  assert(data.warnings.some((w) => w.includes('точность')));
  assert(data.transfers.every((t) => t.from && t.to && t.symbol && t.asset));
});
test('friendly TON addresses canonicalize to raw keys shared by graph messages', async () => {
  const { status, data } = await call('ton', 'address', 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c');
  assert.equal(status, 200);
  assert.equal(data.canonical_address, '0:' + '0'.repeat(64));
  assert.equal(data.transfers[0].to, data.canonical_address);
  assert.equal(data.transfers[0].amount, '0.500000000');
});
test('TON checksum corruption is rejected rather than querying a different wallet', async () => {
  assert.equal((await call('ton', 'address', 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9d')).status, 400);
});
test.after(() => {
  globalThis.fetch = fetchOriginal;
});
