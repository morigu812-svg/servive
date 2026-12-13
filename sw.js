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

  // Only immutable, commit-pinned HTML can be reused without revalidation.
  const game = new URL('./game/',self.registration.scope);
  if (request.mode === 'navigate' && url.pathname.startsWith(game.pathname) && /\.html$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const pinned = /\/[a-f0-9]{40}\/game\/$/i.test(game.pathname);
      const key = new URL(url);
      if (pinned) {
        key.searchParams.delete('chunkunload');
        key.searchParams.delete('meshworkers');
        const hit = await caches.match(key.href).catch(()=>null);
        if (hit) return hit;
      }
      try {
        const response = await fetch(request);
        if (response.status === 200 && /text\/html/i.test(response.headers.get('Content-Type') || '')) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.put(key.href,copy)).catch(()=>{}));
        }
        return response;
      } catch (error) {
        const cached = await caches.match(key.href) || await caches.match(request,{ignoreSearch:true});
        if (cached) return cached;
        throw error;
      }
    })());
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
