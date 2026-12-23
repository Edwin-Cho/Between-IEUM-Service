// Shows offline.html when the app is opened without a connection. It keeps nothing else, so nobody gets an old version of the app.
const kept = 'ieum-offline-1', files = ['offline.html', 'icon-192.png']
addEventListener('install', e => {
  skipWaiting()
  e.waitUntil(caches.open(kept).then(cache => cache.addAll(files)))
})
addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name !== kept && name.startsWith('ieum-offline')).map(name => caches.delete(name)))).then(() => clients.claim()))
})
addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('offline.html')))
  else if (new URL(e.request.url).pathname.endsWith('/icon-192.png')) e.respondWith(fetch(e.request).catch(() => caches.match('icon-192.png')))
})
