import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSolanaHistory } from '../lib/solana-history.ts';
import { GET } from '../app/api/explorer/route.ts';
const original = globalThis.fetch;
const json = (d) => new Response(JSON.stringify(d));
test('page warnings collapse to one accurate total and disappear after recovery', () => {
  const first = mergeSolanaHistory(
    {},
    {
      transactions: [
        { hash: 'a', decoded: true },
        { hash: 'b', decoded: false },
      ],
      warnings: ['Не удалось расшифровать 1 из 2 транзакций. Граф неполный.'],
      transfers: [{ id: 'a' }],
    },
  );
  const second = mergeSolanaHistory(first, {
    transactions: [{ hash: 'c', decoded: false }],
    warnings: ['Не удалось расшифровать 1 из 1 транзакций. Граф неполный.'],
  });
  assert.equal(second.warnings.length, 1);
  assert.match(second.warnings[0], /1 из 3/);
  assert.equal(second.missing_signatures.length, 2);
  const recovered = mergeSolanaHistory(second, {
    transactions: [
      { hash: 'b', decoded: true },
      { hash: 'c', decoded: true },
    ],
    transfers: [{ id: 'a' }, { id: 'b' }],
  });
  assert.equal(recovered.partial_history, false);
  assert.equal(recovered.decoded_count, 3);
  assert.deepEqual(recovered.warnings, []);
  assert.equal(recovered.transfers.length, 2);
});
test('a failed retry cannot overwrite a successfully decoded transaction', () => {
  const r = mergeSolanaHistory(
    { transactions: [{ hash: 'a', decoded: true, timestamp: '2026-11-02T00:00:00Z' }] },
    { transactions: [{ hash: 'a', decoded: false }] },
  );
  assert.equal(r.transactions[0].decoded, true);
  assert.equal(r.transactions[0].timestamp, '2026-11-02T00:00:00Z');
});
test('recovery decodes only the requested missing signature without rescanning history', async () => {
  const signature = '8'.repeat(88),
    calls = [];
  globalThis.fetch = async (_, options) => {
    const b = JSON.parse(options.body);
    calls.push(b.method);
    if (b.method === 'getBalance') return json({ result: { value: 1 } });
    assert.equal(b.method, 'getTransaction');
    assert.equal(b.params[0], signature);
    return json({
      result: {
        slot: 12,
        blockTime: 1793631891,
        meta: { err: null },
        transaction: { message: { accountKeys: [], instructions: [] } },
      },
    });
  };
  const r = await GET(
    new Request(
      'http://local/api/explorer?network=solana&action=address&mode=extended&q=So11111111111111111111111111111111111111112&retry=' +
        signature,
    ),
  );
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.decoded_count, 1);
  assert.deepEqual(d.missing_signatures, []);
  assert(!calls.includes('getSignaturesForAddress'));
});
test('invalid retry signatures are rejected without contacting providers', async () => {
  globalThis.fetch = async () => {
    throw Error('should not fetch');
  };
  const r = await GET(
    new Request(
      'http://local/api/explorer?network=solana&action=address&q=So11111111111111111111111111111111111111112&retry=bad',
    ),
  );
  assert.equal(r.status, 400);
});
test.after(() => {
  globalThis.fetch = original;
});
