import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { stripTypeScriptTypes } from 'node:module';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serviceURL } from '../lib/remote-explorer.ts';
const root = path.dirname(fileURLToPath(import.meta.url));
const apiOrigin = process.env.BLOCKRADIA_API_URL || 'https://blockradia-api.onrender.com';
await writeFile(
  path.join(root, 'service.json'),
  JSON.stringify({ apiUrl: apiOrigin === 'direct' ? null : serviceURL(apiOrigin) }),
);
await build({
  configFile: false,
  root: path.join(root, 'ui'),
  plugins: [react()],
  css: { postcss: { plugins: [] } },
  base: '/',
  build: { outDir: path.join(root, 'ui-dist'), emptyOutDir: true },
});
// Compiled imports keep their relative layout: lib/x.ts -> desktop/x.mjs, lib/explorer/x.ts -> desktop/explorer/x.mjs.
const toModule = (code) => code.replace(/(from\s+'[^']+)\.ts'/g, "$1.mjs'");
const source = await readFile(path.join(root, '../app/api/explorer/route.ts'), 'utf8');
await writeFile(path.join(root, 'api.mjs'), toModule(stripTypeScriptTypes(source)).replaceAll('../../../lib/', './'));
await mkdir(path.join(root, 'explorer'), { recursive: true });
for (const file of await readdir(path.join(root, '../lib/explorer'))) {
  if (!file.endsWith('.ts')) continue;
  const code = await readFile(path.join(root, '../lib/explorer', file), 'utf8');
  await writeFile(path.join(root, 'explorer', file.replace(/\.ts$/, '.mjs')), toModule(stripTypeScriptTypes(code)));
}
for (const name of [
  'bounded-json',
  'aml-scanners',
  'aml-scanner-types',
  'address-normalize',
  'archive-history',
  'solana-throttle',
  'remote-explorer',
  'alchemy',
  'network-statistics',
  'network-fees',
  'market-data',
  'exchange-candles',
]) {
  const source = await readFile(path.join(root, '../lib/' + name + '.ts'), 'utf8');
  const compiled = stripTypeScriptTypes(source);
  await writeFile(
    path.join(root, name + '.mjs'),
    compiled
      .replaceAll('./bounded-json.ts', './bounded-json.mjs')
      .replaceAll('./aml-scanner-types.ts', './aml-scanner-types.mjs')
      .replaceAll('./address-normalize.ts', './address-normalize.mjs'),
  );
}
console.log('Desktop UI and API built.');
