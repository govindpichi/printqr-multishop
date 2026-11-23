
const CACHE_NAME = 'printqr-shell-v4';

const APP_SHELL = [
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png'
];

async function cacheAsset(cache, url, visited = new Set()) {
  const assetUrl = new URL(url, self.location.origin);

  if (
    assetUrl.origin !== self.location.origin ||
    visited.has(assetUrl.href)
  ) return;

  visited.add(assetUrl.href);

  const response = await fetch(assetUrl.href, { cache: 'reload' });

  if (!response.ok) {
    throw new Error(`Could not cache ${assetUrl.pathname}`);
  }

  await cache.put(assetUrl.href, response.clone());

  // Find JavaScript chunks imported by this file.
  if (assetUrl.pathname.endsWith('.js')) {
    const source = await response.clone().text();
    const importPattern =
      /\b(?:from\s*|import\s*\()\s*["']([^"']+\.js)["']/g;

    let match;

    while ((match = importPattern.exec(source)) !== null) {
      const importedUrl = new URL(match[1], assetUrl);
      await cacheAsset(cache, importedUrl.href, visited);
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      // Cache the app shell files.
      await cache.addAll(APP_SHELL);

      // Fetch and cache the production HTML.
      const response = await fetch('/', { cache: 'reload' });

      if (!response.ok) {
        throw new Error('Could not cache PrintQR homepage');
      }

      await cache.put('/', response.clone());

      // Find production JavaScript and CSS referenced by index.html.
      const html = await response.text();
      const assetPattern =
        /(?:src|href)=["']([^"']*\/assets\/[^"']+\.(?:js|css))["']/g;

      const visited = new Set();
      let match;

      while ((match = assetPattern.exec(html)) !== null) {
        await cacheAsset(cache, match[1], visited);
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(key => key.startsWith('printqr-shell-') && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin
  ) return;

  // Do not cache Supabase API or user data.
  if (
    url.pathname.startsWith('/rest/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/storage/')
  ) return;

  // Navigation: network first, cached homepage when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);

          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('/', response.clone());
          }

          return response;
        } catch {
          return (
            await caches.match('/') ||
            new Response('PrintQR is unavailable offline.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain' }
            })
          );
        }
      })()
    );

    return;
  }

  // Cache-first for production assets.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);

        if (cached) return cached;

        try {
          const response = await fetch(request);

          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }

          return response;
        } catch {
          return new Response('Asset unavailable offline.', {
            status: 503
          });
        }
      })()
    );
  }
});
