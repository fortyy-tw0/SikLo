/*
 * Keeps a copy of the app's own files so it opens without a connection.
 * It handles files only: nothing about the person passes through it or is
 * stored by it. build.mjs fills in the file list and a version made from it.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('siklo-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    // A newer page when there is a connection, the saved one when there is not
    e.respondWith(fetch(e.request).catch(() => caches.match('/')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => {
    // The language model's engine is large, so it is kept only once it has been used
    if (res.ok && url.pathname.startsWith('/assets/')) {
      const copy = res.clone();
      e.waitUntil(caches.open(VERSION).then((c) => c.put(e.request, copy)));
    }
    return res;
  })));
});
