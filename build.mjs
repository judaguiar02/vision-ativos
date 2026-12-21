// Gera public/js (aplicação empacotada) e public/sw.js (cache offline)
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
fs.rmSync('public/js', { recursive: true, force: true });
await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, splitting: true, format: 'esm', minify: true,
  outdir: 'public/js', target: ['es2020'], chunkNames: 'chunks/[name]-[hash]', logLevel: 'warning',
});
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk('public').filter((f) => !f.endsWith('sw.js')).map((f) => f.replace(/^public\//, ''));
const version = Date.now().toString(36);
// força o navegador a buscar a versão nova (GitHub Pages guarda os arquivos em cache por 10 min)
let html = fs.readFileSync('public/index.html', 'utf8');
html = html.replace(/(js\/main\.js|css\/app\.css|config\.js)(\?v=\w+)?"/g, `$1?v=${version}"`);
fs.writeFileSync('public/index.html', html);
fs.writeFileSync('public/sw.js', `// Gerado por build.mjs — cache do aplicativo para uso offline
const CACHE = 'vc-ativos-${version}';
const FILES = ${JSON.stringify(['./', ...files])};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rede primeiro (pega sempre a versão nova); sem internet, usa o que está guardado
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : undefined))));
});
`);
const size = walk('public/js').reduce((s, f) => s + fs.statSync(f).size, 0);
console.log('build ok', files.length, 'arquivos,', Math.round(size / 1024), 'KB de JS');
