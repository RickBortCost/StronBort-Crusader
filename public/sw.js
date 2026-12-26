// Gioco disponibile senza rete. La pagina si chiede prima alla rete; il resto ha un nome che cambia a ogni versione.
const CACHE = 'brace-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const { request } = e
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  // la musica arriva a pezzi: non si conserva
  if (request.headers.has('range')) return
  const fresh = request.mode === 'navigate' || url.pathname.endsWith('.webmanifest')
  e.respondWith(caches.open(CACHE).then(async cache => {
    const stored = await cache.match(request)
    if (stored && !fresh) return stored
    try {
      const response = await fetch(request)
      if (response.ok) {
        const copy = response.clone()
        // se lo spazio è finito il file arrivato si usa lo stesso, solo non si conserva
        e.waitUntil((async () => {
          // di ogni file resta solo l'ultima versione
          if (url.search) for (const old of await cache.keys()) if (new URL(old.url).pathname === url.pathname && old.url !== request.url) await cache.delete(old)
          await cache.put(request, copy)
        })().catch(() => {}))
      }
      return response
    } catch (error) {
      if (stored) return stored
      throw error
    }
  }))
})
