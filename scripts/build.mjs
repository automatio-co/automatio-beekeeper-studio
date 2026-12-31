// Builds dist/ and packs the release file: automatio-<version>.zip
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const { id, version } = JSON.parse(readFileSync('manifest.json', 'utf8'));
await build({
  entryPoints: ['src/view.js', 'src/view.css'],
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  legalComments: 'eof',
});
const zip = `${id}-${version}.zip`;
rmSync(zip, { force: true });
execFileSync('zip', ['-qr', zip, 'manifest.json', 'index.html', 'dist', 'LICENSE', 'THIRD-PARTY-LICENSES.txt', 'README.md']);
console.log(zip);
