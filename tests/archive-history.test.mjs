import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveHistory, blockAtTime, solanaArchiveTransaction } from '../lib/archive-history.ts';
import { alchemyAddress } from '../lib/alchemy.ts';
import { GET, localExplorer } from '../app/api/explorer/route.ts';
const base = 1700000000,
  start = (base + 40 * 60) * 1000,
  end = (base + 45 * 60) * 1000;
const deps = (overrides) => ({
  read: async () => {
    throw Error('Unexpected read');
  },
  evm: {},
  alchemy: async () => {
    throw Error('Unexpected Alchemy');
  },
  tronNode: async () => {
    throw Error('Unexpected TRON');
  },
  tronTx: async (tx, block) => ({ ...tx, timestamp: new Date(block.block_header.raw_data.timestamp).toISOString() }),
  tonRaw: (a) => '0:' + a,
  tonBundle: (data) => ({ transactions: data.transactions }),
  ...overrides,
});
test('block time search includes exact end boundary and handles pre-genesis ranges', async () => {
  assert.equal(await blockAtTime(100, base + 45 * 60, async (h) => base + h * 60), 45);
  assert.equal(await blockAtTime(100, base - 1, async (h) => base + h * 60), -1);
});
test('desktop TRON and Solana date requests keep local validation instead of depending on shared-server access', async () => {
  const old = process.env.BLOCKRADIA_API_URL,
    fetch = globalThis.fetch;
  process.env.BLOCKRADIA_API_URL = 'https://shared.test';
  globalThis.fetch = async () => {
    throw Error('Remote server should not be contacted');
  };
  try {
    for (const network of ['tron', 'solana']) {
      const response = await GET(
        new Request('http://desktop/api/explorer?network=' + network + '&action=history&start=invalid&end=1'),
      );
      assert.equal(response.status, 400);
    }
  } finally {
    globalThis.fetch = fetch;
    if (old === undefined) delete process.env.BLOCKRADIA_API_URL;
    else process.env.BLOCKRADIA_API_URL = old;
  }
});
test('archive provider errors cannot expose the server API key', async () => {
  const old = process.env.ALCHEMY_API_KEY,
    fetch = globalThis.fetch;
  process.env.ALCHEMY_API_KEY = 'private-test-key';
  globalThis.fetch = async () => Response.json({ error: { message: 'Invalid private-test-key' } });
  try {
    const response = await localExplorer(
      new Request('http://local/api/explorer?network=ethereum&action=history&start=1&end=2'),
    );
    assert.equal(response.status, 502);
    assert(!(await response.text()).includes('private-test-key'));
  } finally {
    globalThis.fetch = fetch;
    if (old === undefined) delete process.env.ALCHEMY_API_KEY;
    else process.env.ALCHEMY_API_KEY = old;
  }
});
test('time search respects an explicit pruned archive floor without inventing an empty result', async () => {
  const get = async (h) => {
    if (h < 60) throw Error('pruned history unavailable: requested ' + h + ', earliest available 60');
    return base + h * 60;
  };
  assert.equal(await blockAtTime(100, base + 80 * 60, get), 80);
  await assert.rejects(blockAtTime(100, base + 40 * 60, get), /precede/);
});
for (const network of ['ethereum', 'base', 'arbitrum', 'polygon', 'optimism'])
  test(network + ' loads historical blocks instead of filtering the current feed', async () => {
    const result = await archiveHistory(
      network,
      start,
      end,
      '',
      deps({
        evm: { [network]: { rpc: 'https://rpc.test', api: 'https://index.test', symbol: 'ETH' } },
        read: async (_, body) => {
          if (body.method === 'eth_blockNumber') return { result: '0x64' };
          assert.equal(body.method, 'eth_getBlockByNumber');
          const height = parseInt(body.params[0], 16);
          return {
            result: {
              number: body.params[0],
              timestamp: '0x' + (base + height * 60).toString(16),
              transactions: body.params[1]
                ? Array.from({ length: 120 }, (_, i) => ({
                    hash: height + '-' + i,
                    from: 'alice',
                    to: 'bob',
                    value: '0x20',
                    input: '0x',
                  }))
                : ['unexpanded-hash'],
            },
          };
        },
      }),
    );
    assert.equal(result.transactions.length, 100);
    assert(result.transactions.every((tx) => tx.block_number === 45));
    assert.equal(result.transactions[0].value, '32');
    assert.equal(result.partial_history, false);
  });
test('EVM wallet indexer gets real block bounds and returns only in-range transactions', async () => {
  let requested;
  const result = await archiveHistory(
    'ethereum',
    start,
    end,
    'alice',
    deps({
      evm: { ethereum: { rpc: 'https://rpc.test', api: 'https://index.test', symbol: 'ETH' } },
      read: async (url, body) => {
        if (!body) {
          requested = new URL(url);
          return {
            result: [
              {
                hash: 'hash',
                from: 'alice',
                to: 'bob',
                value: '55',
                blockNumber: '42',
                timeStamp: String(base + 42 * 60),
                isError: '1',
              },
            ],
          };
        }
        if (body.method === 'eth_blockNumber') return { result: '0x64' };
        const height = parseInt(body.params[0], 16);
        return { result: { timestamp: '0x' + (base + height * 60).toString(16), transactions: [] } };
      },
    }),
  );
  assert.equal(requested.searchParams.get('startblock'), '40');
  assert.equal(requested.searchParams.get('endblock'), '45');
  assert.equal(result.transactions[0].status, 'error');
});
test('TON sends start/end utime and account, never a latest-only query', async () => {
  let requested;
  const result = await archiveHistory(
    'ton',
    start,
    end,
    'account',
    deps({
      read: async (url) => {
        requested = new URL(url);
        return { transactions: [{ hash: 'ton', timestamp: new Date(start).toISOString() }] };
      },
    }),
  );
  assert.equal(requested.searchParams.get('start_utime'), String(start / 1000));
  assert.equal(requested.searchParams.get('end_utime'), String(end / 1000));
  assert.equal(requested.searchParams.get('account'), '0:account');
  assert.equal(result.transactions.length, 1);
});
test('TRON wallet dates apply to both native and TRC20 histories', async () => {
  const urls = [];
  const result = await archiveHistory(
    'tron',
    start,
    end,
    'address',
    deps({
      read: async (url) => {
        const u = new URL(url);
        urls.push(u);
        return {
          data: url.includes('trc20')
            ? [
                {
                  transaction_id: 'token',
                  block_timestamp: start,
                  from: 'alice',
                  to: 'bob',
                  value: '1234567',
                  token_info: { decimals: 6, symbol: 'USDT' },
                },
              ]
            : [],
        };
      },
    }),
  );
  assert.equal(urls.length, 2);
  for (const u of urls) {
    assert.equal(u.searchParams.get('min_timestamp'), String(start));
    assert.equal(u.searchParams.get('max_timestamp'), String(end));
  }
  assert.equal(result.transactions[0].token_amount, '1.234567');
});
test('TRON overview locates the selected block instead of current head', async () => {
  const result = await archiveHistory(
    'tron',
    start,
    end,
    '',
    deps({
      tronNode: async (path, body) => {
        const height = path.includes('getnow') ? 100 : body.num;
        return {
          block_header: { raw_data: { number: height, timestamp: (base + height * 60) * 1000 } },
          transactions: Array.from({ length: 110 }, (_, i) => ({ hash: height + '-' + i, block_number: height })),
        };
      },
    }),
  );
  assert.equal(result.transactions.length, 100);
  assert.equal(result.transactions[0].block_number, 45);
});
test('Solana archive loads historical blocks and excludes vote transactions', async () => {
  const result = await archiveHistory(
    'solana',
    start,
    end,
    '',
    deps({
      read: async (_, body) => {
        const [slot] = body.params;
        if (body.method === 'getSlot') return { result: 100 };
        if (body.method === 'getBlockTime') return { result: base + slot * 60 };
        if (body.method === 'getBlocks')
          return { result: Array.from({ length: body.params[1] - slot + 1 }, (_, i) => slot + i) };
        if (body.method === 'getBlock')
          return {
            result: {
              blockTime: base + slot * 60,
              transactions: Array.from({ length: 120 }, (_, i) => ({
                transaction: {
                  signatures: [slot + '-' + i],
                  message: {
                    instructions: [
                      {
                        program: i === 0 ? 'vote' : 'system',
                        parsed: { type: 'transfer', info: { source: 'alice', destination: 'bob', lamports: '15' } },
                      },
                    ],
                  },
                },
                meta: { err: null },
              })),
            },
          };
        throw Error(body.method);
      },
    }),
  );
  assert.equal(result.transactions.length, 100);
  assert(result.transactions.every((tx) => tx.block_number === 45 && tx.value === '15'));
  assert(!result.transactions.some((tx) => tx.hash === '45-0'));
});
test('Solana address archive anchors pagination at the chosen date and retains real metadata if decoding fails', async () => {
  let before;
  const result = await archiveHistory(
    'solana',
    start,
    end,
    'alice',
    deps({
      read: async (_, body) => {
        const [slot] = body.params;
        if (body.method === 'getSlot') return { result: 100 };
        if (body.method === 'getBlockTime') return { result: base + slot * 60 };
        if (body.method === 'getBlocks') return { result: [slot] };
        if (body.method === 'getSignaturesForAddress') {
          before = body.params[1].before;
          return { result: [{ signature: 'hash', slot: 42, blockTime: base + 42 * 60, err: null }] };
        }
        if (body.method === 'getBlock' && body.params[1].transactionDetails === 'signatures')
          return { result: { signatures: ['boundary'] } };
        throw Error('Decode failed');
      },
    }),
  );
  assert.equal(before, 'boundary');
  assert.equal(result.transactions[0].hash, 'hash');
  assert.equal(result.transactions[0].block_number, 42);
  assert.equal(result.partial_history, true);
  assert.equal(result.transactions[0].value, undefined);
});
test('unknown Solana amounts are left unknown rather than invented from balance deltas', () => {
  const tx = solanaArchiveTransaction(
    { transaction: { signatures: ['x'], message: { instructions: [] } }, meta: { err: null } },
    42,
    base,
  );
  assert.equal(tx.value, undefined);
  assert.equal(tx.from, undefined);
});
test('Solana date search skips pruned slots and identifies unavailable older dates', async () => {
  const read = async (_, body) => {
    const [slot, last] = body.params;
    if (body.method === 'getSlot') return { result: 100 };
    if (body.method === 'getBlockTime') {
      if (slot < 60) throw Error('Block cleaned up. First available block: 60');
      return { result: base + slot * 60 };
    }
    if (body.method === 'getBlocks') return { result: slot < 60 ? [] : [last] };
    if (body.method === 'getBlock')
      return {
        result: {
          blockTime: base + slot * 60,
          transactions: Array.from({ length: 100 }, (_, i) => ({
            transaction: { signatures: [String(i)], message: { instructions: [] } },
            meta: { err: null },
          })),
        },
      };
    throw Error(body.method);
  };
  const result = await archiveHistory('solana', (base + 70 * 60) * 1000, (base + 80 * 60) * 1000, '', deps({ read }));
  assert.equal(result.transactions.length, 100);
  assert.equal(result.transactions[0].block_number, 80);
  await assert.rejects(
    archiveHistory('solana', start, end, '', deps({ read })),
    /older than the available public archive/,
  );
});
test('Alchemy date history uses block bounds and follows pages to collect distinct transaction hashes', async () => {
  let pages = 0;
  const data = await alchemyAddress(
    'base',
    'alice',
    'test-key',
    async (_, body) => {
      if (body.method === 'eth_getBalance') return { result: '0x0' };
      if (body.method === 'eth_getCode') return { result: '0x' };
      const options = body.params[0];
      assert.equal(options.fromBlock, '0x28');
      assert.equal(options.toBlock, '0x2d');
      if (options.toAddress) return { result: { transfers: [] } };
      pages++;
      const offset = options.pageKey ? 50 : 0;
      return {
        result: {
          ...(!offset ? { pageKey: 'next' } : {}),
          transfers: Array.from({ length: 50 }, (_, i) => ({
            uniqueId: 'id' + (offset + i),
            hash: 'hash' + (offset + i),
            from: 'alice',
            to: 'bob',
            asset: 'ETH',
            category: 'external',
            rawContract: { decimal: '0x12', value: '0xde0b6b3a7640000' },
            blockNum: '0x2a',
            metadata: { blockTimestamp: '2025-03-02T12:00:00Z' },
          })),
        },
      };
    },
    { from: 40, to: 45 },
  );
  assert.equal(pages, 2);
  assert.equal(data.transactions.length, 100);
  assert.equal(data.partial_history, false);
});
