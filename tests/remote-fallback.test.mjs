import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../app/api/explorer/route.ts';

async function withServer(handler, run) {
  const old = process.env.BLOCKRADIA_API_URL,
    fetch = globalThis.fetch;
  process.env.BLOCKRADIA_API_URL = 'https://shared.test';
  globalThis.fetch = handler;
  try {
    await run();
  } finally {
    globalThis.fetch = fetch;
    if (old === undefined) delete process.env.BLOCKRADIA_API_URL;
    else process.env.BLOCKRADIA_API_URL = old;
  }
}

test('desktop retries Bitcoin locally when the shared server cannot reach providers', async () => {
  const hosts = [];
  await withServer(
    async (url) => {
      const u = new URL(url);
      hosts.push(u.hostname);
      if (u.hostname === 'shared.test')
        return Response.json({ error: 'mempool.space: источник недоступен' }, { status: 502 });
      if (u.pathname.endsWith('/blocks')) return Response.json([{ id: 'b'.repeat(64), height: 900000, timestamp: 1 }]);
      return Response.json([]);
    },
    async () => {
      const response = await GET(new Request('http://desktop/api/explorer?network=bitcoin&action=overview'));
      assert.equal(response.status, 200);
      assert.ok(hosts.includes('shared.test'));
      assert.ok(hosts.some((h) => h === 'blockstream.info' || h === 'mempool.space'));
    },
  );
});

test('desktop keeps the shared server error when the local retry also fails', async () => {
  await withServer(
    async (url) => {
      if (new URL(url).hostname === 'shared.test')
        return Response.json({ error: 'mempool.space: источник недоступен' }, { status: 502 });
      throw Error('offline');
    },
    async () => {
      const response = await GET(
        new Request('http://desktop/api/explorer?network=bitcoin&action=address&q=1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'),
      );
      assert.equal(response.status, 502);
      assert.match((await response.json()).error, /mempool\.space/);
    },
  );
});
