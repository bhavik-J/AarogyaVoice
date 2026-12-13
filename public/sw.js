// Offline support: once opened, the app and the medicine directory keep working without a network.
// Bump CACHE when public/medicines.tsv or the icons change, so phones fetch the new files.
const CACHE = 'aarogyavoice-v3'

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const html = await (await fetch('/', { cache: 'no-store' })).text()
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
    await cache.addAll(['/', ...assets, '/medicines.tsv', '/manifest.webmanifest', '/icon-192.png'])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

const store = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) } return res }

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  // Built files never change under the same name: cache first. Pages: network first, cache when offline.
  const fixed = url.pathname.startsWith('/assets/') || url.pathname.startsWith('/demo/') || url.pathname === '/medicines.tsv'
  e.respondWith(fixed
    ? caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => store(e.request, res)))
    // Only the app page itself is refreshed in the cache; other pages are not stored (the cache stays small).
    : fetch(e.request).then((res) => (url.pathname === '/' ? store(e.request, res) : res))
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('/'))))
})
