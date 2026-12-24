// La compilación reemplaza estas dos constantes (ver vite.config.ts).
const VERSION = '__VERSION__'
const FILES = __FILES__
const CACHE = `gato-app-${VERSION}`

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  // Solo borra versiones viejas de la app; el motor grande vive en otra caché.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gato-app-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate') {
    // Con conexión siempre la versión nueva; sin ella, la guardada.
    e.respondWith(fetch(e.request).catch(() => caches.match('./', { cacheName: CACHE, ignoreVary: true })))
    return
  }
  e.respondWith(caches.match(e.request, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((hit) => hit ?? fetch(e.request)))
})
