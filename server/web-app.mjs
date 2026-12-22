import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { brotliCompress, gzip, constants } from 'node:zlib';
import { promisify } from 'node:util';

const brotli = promisify(brotliCompress),
  gzipAsync = promisify(gzip);

const types = {
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  ttf: 'font/ttf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};
function securityPolicy(telegram) {
  return [
    "default-src 'self'",
    telegram ? "script-src 'self' https://telegram.org" : "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    telegram ? "frame-ancestors 'self' https://web.telegram.org" : "frame-ancestors 'none'",
  ].join('; ');
}

/** Serves the built interface. `telegram: false` runs it as a plain local web app without Telegram scripts. */
export async function createWebApp(directory, { telegram = true } = {}) {
  const policy = securityPolicy(telegram);
  const original = await readFile(join(directory, 'index.html'), 'utf8');
  const index = telegram
    ? original.replace(
        '</head>',
        '<script src="https://telegram.org/js/telegram-web-app.js"></script><script src="/telegram-init.js" defer></script></head>',
      )
    : original;
  const files = new Map([['/', { body: index, type: 'text/html; charset=utf-8', cache: 'no-cache' }]]);
  if (telegram)
    files.set('/telegram-init.js', {
      body: await readFile(new URL('./telegram-init.js', import.meta.url)),
      type: types.js,
      cache: 'no-cache',
    });
  for (const entry of await readdir(join(directory, 'assets'), { withFileTypes: true })) {
    const extension = entry.name.split('.').at(-1);
    if (!entry.isFile() || !/^[\w-]+\.\w+$/.test(entry.name) || !Object.hasOwn(types, extension)) continue;
    files.set('/assets/' + entry.name, {
      body: await readFile(join(directory, 'assets', entry.name)),
      type: types[extension],
      cache: 'public, max-age=31536000, immutable',
    });
  }
  // Files are compressed once, in the background on the zlib thread pool, so the server never blocks;
  // until a version is ready the file is served as is. A version is kept only if it saves a tenth.
  const compressed = new Map();
  const ready = Promise.all(
    [...files].flatMap(([path, file]) =>
      [
        ['br', () => brotli(file.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })],
        ['gzip', () => gzipAsync(file.body, { level: 9 })],
      ].map(async ([encoding, compress]) => {
        try {
          const body = await compress();
          if (body.length < Buffer.byteLength(file.body) * 0.9) compressed.set(encoding + path, body);
        } catch {}
      }),
    ),
  );
  const serve = (path, response, acceptEncoding = '') => {
    const file = files.get(path);
    if (!file) return false;
    const offered = acceptEncoding.split(',').map((part) => {
      const [name, ...params] = part.trim().toLowerCase().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { name, ok: !q || Number(q.slice(2)) > 0 };
    });
    const accepts = (name) => offered.some((o) => o.name === name && o.ok);
    const encoding = accepts('br') ? 'br' : accepts('gzip') ? 'gzip' : null;
    const body = encoding ? compressed.get(encoding + path) : undefined;
    response.writeHead(200, {
      'Content-Type': file.type,
      'Cache-Control': file.cache,
      'Content-Security-Policy': policy,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Accept-Encoding',
      ...(body ? { 'Content-Encoding': encoding } : {}),
    });
    response.end(body || file.body);
    return true;
  };
  return Object.assign(serve, { ready });
}
