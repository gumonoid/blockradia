import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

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
  return (path, response) => {
    const file = files.get(path);
    if (!file) return false;
    response.writeHead(200, {
      'Content-Type': file.type,
      'Cache-Control': file.cache,
      'Content-Security-Policy': policy,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(file.body);
    return true;
  };
}
