import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../app/api/explorer/route.ts';
import { mergeOlderHistory } from '../lib/history-pages.ts';
import { transactionSample, HISTORY_MAX } from '../lib/transaction-sample.ts';
import {
  getBridgeLabel,
  ownershipHints,
  outgoingAssets,
  timeBounds,
  traceTargets,
  visibleAt,
} from '../lib/graph-analysis.ts';

const wallet = 'TCEEJKaAT4mF3AsjqwUUHmHvosq67x3FTz',
  peer = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
const tx = (hash, time) => ({
  txID: hash,
  blockNumber: 1,
  block_timestamp: time,
  ret: [{ contractRet: 'SUCCESS' }],
  raw_data: {
    contract: [
      { type: 'TransferContract', parameter: { value: { amount: 1000000, owner_address: peer, to_address: wallet } } },
    ],
  },
});
const fetchOriginal = globalThis.fetch,
  seen = [];
test.before(() => {
  globalThis.fetch = async (input) => {
    const u = new URL(String(input));
    seen.push(u.href);
    if (u.pathname.endsWith('/wallet/getaccount')) return json({ address: wallet, balance: 5 });
    if (u.pathname.endsWith('/transactions/trc20')) return json({ data: [], meta: {} });
    if (u.pathname.endsWith('/transactions'))
      return u.searchParams.get('fingerprint') === 'page2'
        ? json({ data: [tx('2'.repeat(64), 1700000000000)], meta: {} })
        : json({ data: [tx('1'.repeat(64), 1790000000000)], meta: { fingerprint: 'page2' } });
    return new Response('not mocked', { status: 500 });
  };
});
test.after(() => {
  globalThis.fetch = fetchOriginal;
});
const call = async (params) => {
  const r = await GET(
    new Request('http://local/api/explorer?' + new URLSearchParams(params), {
      headers: { 'X-Blockradia-Client': '1' },
    }),
  );
  return { status: r.status, data: await r.json() };
};

test('address history returns a cursor and the cursor loads the older page', async () => {
  const first = await call({ network: 'tron', action: 'address', q: wallet });
  assert.equal(first.status, 200);
  assert.equal(typeof first.data.next_cursor, 'string');
  const older = await call({ network: 'tron', action: 'address', q: wallet, cursor: first.data.next_cursor });
  assert.equal(older.status, 200);
  assert.deepEqual(
    older.data.transactions.map((t) => t.hash),
    ['2'.repeat(64)],
  );
  assert.equal(older.data.next_cursor, null);
  assert(seen.some((url) => url.includes('fingerprint=page2')));
  // A page of TRC-20 with no cursor of its own is not requested again.
  assert(!seen.some((url) => url.includes('/trc20') && url.includes('fingerprint')));
});
test('malformed or misplaced cursors are rejected before contacting providers', async () => {
  const before = seen.length;
  assert.equal((await call({ network: 'tron', action: 'address', q: wallet, cursor: '%%%' })).status, 400);
  assert.equal((await call({ network: 'tron', action: 'overview', cursor: 'e30' })).status, 400);
  assert.equal(
    (await call({ network: 'solana', action: 'address', q: '11111111111111111111111111111111', cursor: 'e30' })).status,
    400,
  );
  assert.equal(seen.length, before);
});
test('older pages merge without duplicates and stop at the history cap', () => {
  const current = { transactions: [{ hash: 'a' }, { hash: 'b' }], transfers: [{ id: 'a:1' }], next_cursor: 'x' };
  const merged = mergeOlderHistory(current, {
    transactions: [{ hash: 'b' }, { hash: 'c' }],
    transfers: [{ id: 'a:1' }, { id: 'c:1' }],
    next_cursor: 'y',
  });
  assert.deepEqual(
    merged.transactions.map((t) => t.hash),
    ['a', 'b', 'c'],
  );
  assert.equal(merged.transfers.length, 2);
  assert.equal(merged.next_cursor, 'y');
  assert.equal(merged.history_limit, 3);
  assert.equal(
    mergeOlderHistory(current, { transactions: [{ hash: 'a' }], next_cursor: 'z' }).next_cursor,
    null,
    'a page with nothing new stops paging',
  );
  const many = Array.from({ length: HISTORY_MAX + 5 }, (_, i) => ({ hash: 'h' + i }));
  assert.equal(transactionSample(many).length, 100);
  assert.equal(transactionSample(many, 5000).length, HISTORY_MAX);
});
test('bridge labels are network specific and case insensitive on EVM', () => {
  assert.equal(getBridgeLabel('ethereum', '0x8315177AB297BA92A06054CE80A67ED4DBD7ED3A')?.to, 'arbitrum');
  assert.equal(getBridgeLabel('base', '0x4200000000000000000000000000000000000010')?.to, 'ethereum');
  assert.equal(getBridgeLabel('polygon', '0x8315177ab297ba92a06054ce80a67ed4dbd7ed3a'), undefined);
});
const t = (id, from, to, amount, extra = {}) => ({
  id,
  hash: id,
  from,
  to,
  amount: String(amount),
  symbol: 'ETH',
  asset: 'native',
  kind: 'native',
  ...extra,
});
test('common inputs form one cluster; very wide CoinJoin-like inputs are ignored', () => {
  const hints = ownershipHints('bitcoin', [
    t('1', 'a', 'x', 1, { co_inputs: ['a', 'b'] }),
    t('2', 'b', 'y', 1, { co_inputs: ['b', 'c'] }),
    t('3', 'd', 'z', 1, { co_inputs: Array.from({ length: 30 }, (_, i) => 'w' + i) }),
  ]);
  assert.deepEqual(hints, [{ kind: 'common-input', members: ['a', 'b', 'c'] }]);
});
test('common first funder groups wallets but ignores exchanges and later transfers', () => {
  const rows = [
    t('1', '0xF', '0xa', 1, { timestamp: '2026-01-01T00:00:00Z' }),
    t('2', '0xf', '0xB', 1, { timestamp: '2026-01-02T00:00:00Z' }),
    t('3', '0xc', '0xa', 1, { timestamp: '2026-02-01T00:00:00Z' }),
    t('4', '0xe', '0xc', 1, { timestamp: '2026-01-01T00:00:00Z' }),
    t('5', '0xe', '0xd', 1, { timestamp: '2026-01-01T00:00:00Z' }),
  ];
  const hints = ownershipHints('ethereum', rows, { ignoreFunder: (a) => a === '0xe' });
  assert.deepEqual(hints, [{ kind: 'common-funder', via: '0xf', members: ['0xa', '0xb'] }]);
  // Wallets whose own history is not loaded only show who paid them from the root's sample.
  assert.deepEqual(
    ownershipHints('ethereum', rows, { ignoreFunder: (a) => a === '0xe', loaded: (a) => a === '0xa' }),
    [],
  );
});
test('trace targets pick the largest recipients of one asset above the minimum', () => {
  const rows = [
    t('1', 'A', 'b', 5),
    t('2', 'A', 'b', 1),
    t('3', 'A', 'c', 2),
    t('4', 'A', 'd', 0.5),
    t('5', 'A', 'e', 100, { asset: 'usdt', symbol: 'USDT' }),
    t('6', 'x', 'A', 9),
  ];
  assert.deepEqual(
    traceTargets('tron', rows, 'A', { asset: 'native', minAmount: 1, limit: 5 }).map((r) => [r.address, r.total]),
    [
      ['b', 6],
      ['c', 2],
    ],
  );
  assert.deepEqual(
    traceTargets('tron', rows, 'A', { asset: 'native', minAmount: 0, limit: 1 }).map((r) => r.address),
    ['b'],
  );
  assert.deepEqual(
    outgoingAssets('tron', rows, 'A').map((a) => a.asset),
    ['native', 'usdt'],
  );
});
test('timeline keeps undated transfers and filters dated ones by range', () => {
  const rows = [
    t('1', 'a', 'b', 1, { timestamp: '2026-01-01T00:00:00Z' }),
    t('2', 'a', 'c', 1, { timestamp: '2026-03-01T00:00:00Z' }),
    t('3', 'a', 'd', 1),
  ];
  const bounds = timeBounds(rows);
  assert.equal(bounds.min, Date.parse('2026-01-01T00:00:00Z'));
  const range = { from: Date.parse('2026-02-01T00:00:00Z'), to: bounds.max };
  assert.deepEqual(
    rows.filter((r) => visibleAt(r, range)).map((r) => r.id),
    ['2', '3'],
  );
  assert.equal(timeBounds([t('1', 'a', 'b', 1)]), null);
});
