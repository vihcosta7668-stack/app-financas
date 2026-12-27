// Guarda só os arquivos do app. Os dados da planilha nunca entram no cache.
const VERSAO = 'af-v1';
const ARQUIVOS = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'js/app.js', 'js/api.js', 'js/calc.js', 'js/config.js', 'js/ui.js', 'js/util.js', 'js/parsers.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  // o endereço é dividido com outros apps: apaga apenas os caches antigos deste
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('af-') && k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
