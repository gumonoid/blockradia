import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchExplorer, ExplorerTimeoutError } from '../lib/explorer-client.ts';
import { GET } from '../app/api/explorer/route.ts';
const original = globalThis.fetch;
const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
const address = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const request = (network, action, q) =>
  GET(new Request('http://local/api/explorer?' + new URLSearchParams({ network, action, q })));
test('client exits on deadline even when fetch ignores cancellation', async () => {
  let signal;
  globalThis.fetch = async (_, options) => {
    signal = options.signal;
    return new Promise(() => {});
  };
  const start = Date.now();
  await assert.rejects(fetchExplorer('/api', { timeoutMs: 40 }), ExplorerTimeoutError);
  assert(signal.aborted);
  assert(Date.now() - start < 750);
});
test('client deadline includes decoding the response body', async () => {
  globalThis.fetch = async () => ({ ok: true, json: () => new Promise(() => {}) });
  await assert.rejects(fetchExplorer('/api', { timeoutMs: 40 }), ExplorerTimeoutError);
});
test('user cancellation stops waiting without a network response', async () => {
  globalThis.fetch = async () => new Promise(() => {});
  const c = new AbortController(),
    p = fetchExplorer('/api', { signal: c.signal, timeoutMs: 5000 });
  c.abort();
  await assert.rejects(p, (e) => e.name === 'AbortError');
});
test('balance appears without requesting Solana signatures or parsing transactions', async () => {
  const calls = [];
  globalThis.fetch = async (_, options) => {
    const b = JSON.parse(options.body);
    calls.push(b.method);
    assert.equal(b.method, 'getBalance');
    return json({ result: { value: 2500000000 } });
  };
  const r = await request('solana', 'balance', 'So11111111111111111111111111111111111111112');
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.data.coin_balance, 2500000000);
  assert.deepEqual(calls, ['getBalance']);
});
test('server ends a hung request, deduplicates simultaneous callers, and allows a retry', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Promise(() => {});
  };
  const start = Date.now();
  const [a, b] = await Promise.all([request('tron', 'balance', address), request('tron', 'balance', address)]);
  assert.equal(a.status, 502);
  assert.equal(b.status, 502);
  assert.equal(calls, 2);
  assert(Date.now() - start < 8500);
  globalThis.fetch = async () => {
    calls++;
    return json({ address, balance: 1000000 });
  };
  const retry = await request('tron', 'balance', address);
  assert.equal(retry.status, 200);
  assert.equal(calls, 3);
});
test('slow Solana transaction decodes yield partial history instead of holding the wallet indefinitely', async () => {
  let decoded = 0;
  globalThis.fetch = async (_, options) => {
    const b = JSON.parse(options.body);
    if (b.method === 'getBalance') return json({ result: { value: 1000 } });
    if (b.method === 'getSignaturesForAddress') {
      assert.equal(b.params[1].limit, 6);
      return json({
        result: Array.from({ length: 6 }, (_, i) => ({
          signature: String(i).repeat(88),
          slot: 10 + i,
          blockTime: 1793290000,
          err: null,
        })),
      });
    }
    if (b.method === 'getTransaction') {
      decoded++;
      return new Promise(() => {});
    }
    throw Error('Unexpected method');
  };
  const start = Date.now();
  const r = await request('solana', 'address', '11111111111111111111111111111111'),
    d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.transactions.length, 6);
  assert.equal(decoded, 12);
  assert(d.warnings.some((s) => s.includes('6 из 6')));
  assert(Date.now() - start < 35000);
});
test('Solana modes keep direct peers separate from extended inner transfers and paginate independently', async () => {
  const root = '22222222222222222222222222222222',
    a = '33333333333333333333333333333333',
    b = '44444444444444444444444444444444';
  const limits = [];
  globalThis.fetch = async (_, options) => {
    const x = JSON.parse(options.body);
    if (x.method === 'getBalance') return json({ result: { value: 100 } });
    if (x.method === 'getSignaturesForAddress') {
      limits.push(x.params[1]);
      return json({ result: [{ signature: '5'.repeat(88), slot: 1, blockTime: 1793290000 }] });
    }
    if (x.method === 'getTransaction')
      return json({
        result: {
          slot: 1,
          blockTime: 1793290000,
          meta: {
            err: null,
            innerInstructions: [
              {
                instructions: [
                  {
                    program: 'system',
                    parsed: { type: 'transfer', info: { source: a, destination: b, lamports: 20 } },
                  },
                ],
              },
            ],
          },
          transaction: {
            message: {
              accountKeys: [],
              instructions: [
                {
                  program: 'system',
                  parsed: { type: 'transfer', info: { source: root, destination: a, lamports: 10 } },
                },
              ],
            },
          },
        },
      });
    throw Error(x.method);
  };
  const direct = await (await request('solana', 'address', root)).json();
  assert.equal(direct.transfers.length, 1);
  const ext = await (
    await GET(
      new Request(
        'http://local/api/explorer?network=solana&action=address&mode=extended&q=' + root + '&before=previous',
      ),
    )
  ).json();
  assert.equal(ext.transfers.length, 2);
  assert.equal(ext.mode, 'extended');
  assert.deepEqual(limits, [{ limit: 6 }, { limit: 15, before: 'previous' }]);
});

test('Solana version 1 decodes through fallback when primary RPC is blocked', async () => {
  const q = '66666666666666666666666666666666';
  let fallback = 0;
  globalThis.fetch = async (url, options) => {
    const b = JSON.parse(options.body);
    if (String(url).includes('mainnet-beta')) return new Response('{}', { status: 429 });
    fallback++;
    if (b.method === 'getBalance') return json({ result: { value: 1 } });
    if (b.method === 'getSignaturesForAddress')
      return json({ result: [{ signature: '7'.repeat(88), blockTime: 1793290000, slot: 12 }] });
    assert.equal(b.params[1].maxSupportedTransactionVersion, 1);
    return json({
      result: {
        version: 1,
        slot: 12,
        blockTime: 1793290000,
        meta: { err: null },
        transaction: {
          message: {
            accountKeys: [],
            instructions: [
              {
                program: 'system',
                parsed: {
                  type: 'transfer',
                  info: { source: q, destination: '88888888888888888888888888888888', lamports: 100 },
                },
              },
            ],
          },
        },
      },
    });
  };
  const r = await GET(new Request('http://local/api/explorer?network=solana&action=address&mode=extended&q=' + q));
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.decoded_count, 1);
  assert.equal(d.transfers.length, 1);
  assert(fallback >= 3);
});

test.after(() => {
  globalThis.fetch = original;
});
