// Gerado por build.mjs — cache do aplicativo para uso offline
const CACHE = 'vc-ativos-mxxniljl';
const FILES = ["./","config.js","css/app.css","fonts/inter-latin-400-normal.woff2","fonts/inter-latin-500-normal.woff2","fonts/inter-latin-600-normal.woff2","fonts/montserrat-latin-600-normal.woff2","fonts/montserrat-latin-700-normal.woff2","fonts/montserrat-latin-800-normal.woff2","img/icon-192.png","img/icon-512.png","img/logo-branco.png","img/logo.png","img/simbolo-branco.png","index.html","js/chunks/JsBarcode-EHHFK6V2.js","js/chunks/browser-SWP77H7D.js","js/chunks/chunk-ETOMFKZJ.js","js/chunks/chunk-KX3HFV7O.js","js/chunks/chunk-LMQXHPVL.js","js/chunks/data-firebase-6JHETCHH.js","js/chunks/esm-WFO44I55.js","js/chunks/html2canvas-BZX7TDKO.js","js/chunks/index.es-5WJTYANG.js","js/chunks/jspdf.es.min-RGA37GHO.js","js/chunks/jszip.min-7DYSPU2Z.js","js/chunks/purify.es-IMQKCAKS.js","js/chunks/util-X2W6MURL.js","js/chunks/xlsx-IOBSMQCJ.js","js/main.js","manifest.webmanifest"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rede primeiro (pega sempre a versão nova); sem internet, usa o que está guardado
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : undefined))));
});
