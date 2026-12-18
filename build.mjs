// Build script: bundle src/main.js → IIFE, inline CSS + JS into a single HTML file.
// Usage: npm install && npm run build   (or: OUT_DIR=/some/dir OUT_NAME=game.html node build.mjs)
import { build, transform } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.OUT_DIR || root;
const minify = process.env.MINIFY !== '0';
const outName = process.env.OUT_NAME || 'index.html';

const t0 = Date.now();
const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome90', 'safari15', 'firefox90'],
  minify,
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
});
let js = result.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script');

let css = await readFile(path.join(root, 'src/style.css'), 'utf8');
if (minify) {
  const r = await transform(css, { loader: 'css', minify: true, target: ['chrome90', 'safari15', 'firefox90'] });
  css = r.code;
}
css = css.replace(/<\/style/gi, '<\\/style');

let html = await readFile(path.join(root, 'src/index.template.html'), 'utf8');
html = html.replace('%%CSS%%', () => css).replace('%%JS%%', () => js);

await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, outName);
await writeFile(outFile, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
console.log(`[build] ${outFile}  (${kb} KB, minify=${minify}, ${Date.now() - t0} ms)`);