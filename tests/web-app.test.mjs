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
test('local web app serves fonts without Telegram scripts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'blockradia-web-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
  await writeFile(join(dir, 'assets', 'report-font-abc.ttf'), 'font');
  await writeFile(join(dir, 'assets', 'notes.txt'), 'no');
  const server = createGateway(async () => Response.json({ ok: true }), {
    webApp: await createWebApp(dir, { telegram: false }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const page = await fetch(origin + '/');
    assert.doesNotMatch(await page.text(), /telegram/);
    const policy = page.headers.get('content-security-policy');
    assert.doesNotMatch(policy, /telegram\.org/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.equal((await fetch(origin + '/telegram-init.js')).status, 404);
    const font = await fetch(origin + '/assets/report-font-abc.ttf');
    assert.equal(font.status, 200);
    assert.equal(font.headers.get('content-type'), 'font/ttf');
    assert.equal((await fetch(origin + '/assets/notes.txt')).status, 404);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('static files are served compressed when the browser accepts it', async () => {
  const { brotliDecompressSync, gunzipSync } = await import('node:zlib');
  const dir = await mkdtemp(join(tmpdir(), 'blockradia-web-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
  const script = 'console.log("blockradia");\n'.repeat(400);
  await writeFile(join(dir, 'assets', 'main-abc.js'), script);
  const webApp = await createWebApp(dir, { telegram: false });
  await webApp.ready;
  const server = createGateway(async () => Response.json({ ok: true }), { webApp });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { request } = await import('node:http');
  const get = (encoding) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port: server.address().port,
          path: '/assets/main-abc.js',
          headers: { 'accept-encoding': encoding },
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
        },
      );
      req.on('error', reject);
      req.end();
    });
  try {
    const br = await get('gzip, deflate, br');
    assert.equal(br.headers['content-encoding'], 'br');
    assert.equal(br.headers.vary, 'Accept-Encoding');
    assert.equal(brotliDecompressSync(br.body).toString(), script);
    assert(br.body.length < script.length / 5);
    const gz = await get('gzip');
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(gz.body).toString(), script);
    const refused = await get('br;q=0, gzip;q=0');
    assert.equal(refused.headers['content-encoding'], undefined);
    assert.equal(refused.body.toString(), script);
    const none = await get('');
    assert.equal(none.headers['content-encoding'], undefined);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
