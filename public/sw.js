// Gerado por build.mjs — cache do aplicativo para uso offline
const CACHE = 'vc-ativos-mxwkwwaf';
const FILES = ["./","config.js","css/app.css","img/icon-192.png","img/icon-512.png","img/logo.png","index.html","js/chunks/JsBarcode-NBTPHZ6D.js","js/chunks/browser-OGE3WJWD.js","js/chunks/chunk-KX3HFV7O.js","js/chunks/chunk-PDJIM54Z.js","js/chunks/chunk-QHDNOTBI.js","js/chunks/data-firebase-CBBN6EVS.js","js/chunks/esm-5AYIN4O7.js","js/chunks/html2canvas-FKRGU6UA.js","js/chunks/index.es-ODLIKFRI.js","js/chunks/jspdf.es.min-OKGI3FOQ.js","js/chunks/purify.es-NKFFM6OC.js","js/chunks/util-F7H6Y3F6.js","js/chunks/xlsx-PUFGWWMI.js","js/main.js","manifest.webmanifest"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rede primeiro (pega sempre a versão nova); sem internet, usa o que está guardado
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : undefined))));
});
