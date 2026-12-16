// Builds the browser interface into dist/. The server serves it together with /api/explorer.
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  configFile: false,
  root: path.join(root, 'web'),
  plugins: [react()],
  css: { postcss: { plugins: [] } },
  base: '/',
  build: { outDir: path.join(root, 'dist'), emptyOutDir: true },
});
console.log('Web interface built.');
