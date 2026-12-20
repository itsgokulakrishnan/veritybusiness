import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [path.join(root, 'scripts/auth-client.js')],
  outfile: path.join(root, 'public/auth-client.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
});
