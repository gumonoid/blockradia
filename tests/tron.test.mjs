import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../app/api/explorer/route.ts';
const original = globalThis.fetch;
const json = (d) => new Response(JSON.stringify(d));
const call = (q, action) =>
  GET(new Request('http://local/api/explorer?' + new URLSearchParams({ network: 'tron', q, action })));
test('TRON balance falls back to PublicNode when TronGrid fails', async () => {
  const q = 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn';
  globalThis.fetch = async (url) =>
    String(url).includes('api.trongrid.io') ? new Response('{}', { status: 503 }) : json({ address: q, balance: 123 });
  const r = await call(q, 'balance'),
    d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.data.coin_balance, 123);
  assert.equal(d.source_name, 'PublicNode');
});
test('TRON history remains visible when both balance providers fail', async () => {
  const q = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.includes('/wallet/')) return new Response('{}', { status: 503 });
    if (url.includes('/trc20'))
      return json({
        data: [
          {
            type: 'Transfer',
            transaction_id: 'a'.repeat(64),
            from: q,
            to: 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn',
            value: '1000000',
            token_info: { decimals: 6, symbol: 'USDT', address: 'token' },
          },
        ],
      });
    return json({ data: [] });
  };
  const r = await call(q, 'address'),
    d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.data.coin_balance, null);
  assert.equal(d.transfers.length, 1);
  assert(d.warnings.some((w) => w.includes('Баланс TRON временно недоступен')));
});
test('TRON failed history is not presented as empty history', async () => {
  const q = 'TCEEJKaAT4mF3AsjqwUUHmHvosq67x3FTz';
  globalThis.fetch = async (url) =>
    String(url).includes('/wallet/getaccount')
      ? json({ address: q, balance: 500 })
      : new Response('{}', { status: 503 });
  const r = await call(q, 'address'),
    d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.data.coin_balance, 500);
  assert.match(d.history_error, /История TRON временно недоступна/);
});
test('malformed TRON transaction timestamp cannot crash network overview', async () => {
  globalThis.fetch = async () =>
    json({
      block_header: { raw_data: { number: 123, timestamp: 1793631891000 } },
      transactions: [
        { txID: 'a'.repeat(64), raw_data: { timestamp: 9e18, contract: [] }, ret: [{ contractRet: 'SUCCESS' }] },
        {
          txID: 'b'.repeat(64),
          raw_data: { timestamp: 1793631891000, contract: [] },
          ret: [{ contractRet: 'SUCCESS' }],
        },
      ],
    });
  const r = await call('date-regression', 'overview'),
    d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.transactions.length, 2);
  assert.equal(d.transactions[0].timestamp, undefined);
  assert.equal(d.transactions[1].timestamp, '2026-11-02T15:04:51.000Z');
  assert(d.chart.length > 0);
});
test('invalid market chart timestamp does not discard current TRX price', async () => {
  globalThis.fetch = async (url) =>
    String(url).includes('/current/')
      ? json({ coins: { 'coingecko:tron': { price: 0.3, timestamp: 1793631891 } } })
      : json({
          coins: {
            'coingecko:tron': {
              prices: [
                { timestamp: 9e18, price: 0.2 },
                { timestamp: 1793631891, price: 0.3 },
              ],
            },
          },
        });
  const r = await call('', 'market'),
    d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.price, 0.3);
  assert.equal(d.chart.length, 1);
});
test('partial TRC20 history can be retried immediately and uses a smaller fallback page', async () => {
  const q = 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn';
  let fail = true;
  const limits = [];
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.includes('/getaccount')) return json({ address: q, balance: 10 });
    if (url.includes('/trc20')) {
      limits.push(new URL(url).searchParams.get('limit'));
      return fail
        ? new Response('{}', { status: 503 })
        : json({
            data: [
              {
                type: 'Transfer',
                transaction_id: 'c'.repeat(64),
                from: q,
                to: 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
                value: '1',
                token_info: { decimals: 6, symbol: 'USDT', address: 'token' },
              },
            ],
          });
    }
    return json({ data: [] });
  };
  const first = await (await call(q, 'address')).json();
  assert.equal(first.partial_history, true);
  fail = false;
  const second = await (await call(q, 'address')).json();
  assert.equal(second.partial_history, false);
  assert.equal(second.transfers.length, 1);
  // A failing page is retried once, then the smaller fallback page (also retried once) is tried.
  assert.deepEqual(limits, ['100', '100', '20', '20', '100']);
});

test.after(() => {
  globalThis.fetch = original;
});
