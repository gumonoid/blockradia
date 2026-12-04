import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGateway } from '../server/http.mjs';
import { createWebApp } from '../server/web-app.mjs';
test('Mini App serves the built UI with Telegram bootstrap and a strict policy', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'blockradia-web-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(
    join(dir, 'index.html'),
    '<!doctype html><html><head><title>BlockRadia</title></head><body></body></html>',
  );
  await writeFile(join(dir, 'assets', 'main-abc123.js'), 'console.log(1)');
  await writeFile(join(dir, 'assets', 'main-abc123.css'), 'body{}');
  await writeFile(join(dir, 'assets', 'secret.txt'), 'no');
  const server = createGateway(async () => Response.json({ ok: true }), { webApp: await createWebApp(dir) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const page = await fetch(origin + '/');
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /telegram-web-app\.js/);
    assert.match(html, /\/telegram-init\.js/);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'self' https:\/\/web\.telegram\.org/);
    assert.equal((await fetch(origin + '/telegram-init.js')).status, 200);
    const script = await fetch(origin + '/assets/main-abc123.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /javascript/);
    assert.match(script.headers.get('cache-control'), /immutable/);
    assert.equal((await fetch(origin + '/assets/main-abc123.css')).status, 200);
    assert.equal((await fetch(origin + '/assets/secret.txt')).status, 404);
    assert.equal((await fetch(origin + '/../package.json')).status, 404);
    assert.equal((await fetch(origin + '/api/explorer?network=bitcoin')).status, 200);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
