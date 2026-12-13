const CACHE_NAME = 'apex-launcher-pwa-v1';
const CORE_FILES = ['./index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('apex-launcher-pwa-') && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Let the browser stream game documents directly. Never tee large
  // responses into Cache Storage during startup. Reuse existing offline copies.
  const game = new URL('./game/', self.registration.scope);
  if (url.pathname.startsWith(game.pathname)) {
    if (request.mode === 'navigate' && /\.html$/i.test(url.pathname)) {
      event.respondWith(fetch(request).catch(async error => {
        const cached = await caches.match(request, {ignoreSearch:true});
        if (cached) return cached;
        throw error;
      }));
    }
    return;
  }

  // HTML は新しい内容を優先し、通信できない場合は保存済み画面を表示
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match(request)) || (await caches.match('./index.html'));
      }
    })());
    return;
  }

  // 同一サイト内のファイルはキャッシュを優先し、未保存ならネットワークから取得
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return new Response('オフラインです。このファイルはまだ端末に保存されていません。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
