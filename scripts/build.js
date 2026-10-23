// Build a single self-contained dist/index.html (JS + CSS inlined, no module loading, no file:// issues).
// Targets Chromium 80+ so older Fire OS WebViews work; esbuild lowers modern syntax and CSS (e.g. `inset`).
import { build, transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });

const js = await build({ entryPoints: [path.join(root, 'src/ui/app.js')], bundle: true, minify: true, format: 'iife', target: ['chrome80'], write: false, legalComments: 'none' });
const css = await transform(fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8'), { loader: 'css', minify: true, target: 'chrome80' });
let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
// NOTE: function replacers on purpose: minified JS contains "$'" / "$&" which String.replace would expand.
const inlineJs = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
html = html.replace('<link rel="stylesheet" href="styles.css">', () => `<style>${css.code}</style>`)
  .replace('<script type="module" src="ui/app.js"></script>', () => `<script>${inlineJs}</script>`)
  .replace('<link rel="preconnect"', () => '<link rel="manifest" href="manifest.webmanifest">\n  <link rel="preconnect"');
if (html.includes('src="ui/app.js"') || html.includes('href="styles.css"')) throw new Error('build: inlining failed');
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(root, 'src/manifest.webmanifest'), path.join(out, 'manifest.webmanifest'));
console.log(`dist/index.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
