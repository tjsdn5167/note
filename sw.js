// 노트앱 v18: 네트워크 우선 업데이트 + 오프라인 폴백
const CACHE_NAME = 'noteapp-v18-doc-header-spacing';
const APP_FILES = ['./', './index.html', './manifest.webmanifest', './icon.png', './icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 최신 파일을 캐시에 넣되, 프리캐시 실패가 업데이트 자체를 막지 않게 합니다.
    await Promise.all(APP_FILES.map(async path => {
      try {
        const url = new URL(path, self.registration.scope);
        const response = await fetch(new Request(url.href, { cache: 'reload' }));
        if (response.ok) await cache.put(url.href, response);
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('noteapp-') && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 문서와 서비스 워커 스크립트는 항상 네트워크에서 최신본을 확인합니다.
  if (request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/sw.js')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(new Request(request, { cache: 'no-store' }));
        if (response.ok && (request.mode === 'navigate' || url.pathname.endsWith('/index.html'))) {
          const key = new URL('./index.html', self.registration.scope).href;
          await cache.put(key, response.clone());
        }
        return response;
      } catch (error) {
        const key = new URL('./index.html', self.registration.scope).href;
        const fallback = await cache.match(request) || await cache.match(key);
        if (fallback) return fallback;
        throw error;
      }
    })());
    return;
  }

  // 이미지/매니페스트 등은 네트워크 우선, 오프라인일 때만 캐시를 사용합니다.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(new Request(request, { cache: 'no-cache' }));
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      const fallback = await cache.match(request);
      if (fallback) return fallback;
      throw error;
    }
  })());
});
