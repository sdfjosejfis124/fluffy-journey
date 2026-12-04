const prefix = 'puzzlelens:' + self.registration.scope + ':';
const cacheName = prefix + '2';
const assets = ['./index.html', './style.css', './app.mjs', './engine.mjs',
  './camera.mjs', './live.mjs', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const urls = new Set(assets.map(path => new URL(path, self.registration.scope).href));
const index = new URL('./index.html', self.registration.scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    [...urls].map(url => new Request(url, { cache: 'reload' }))
  )));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const path = url.origin + url.pathname;
  if (event.request.mode === 'navigate' && (path === index || path === self.registration.scope)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(index) || fetch(event.request)));
  } else if (urls.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(event.request) || fetch(event.request)));
  }
});