const CACHE_NAME = 'security-videos-cache-v35'; // Increment this on each deployment - v14: dark mode support
const urlsToCache = [
  '/',
  '/index.html',
  '/manifest.json',
  // Add more assets as needed
];

// Install: cache new assets
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache))
  );
  self.skipWaiting(); // Activate new SW immediately
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    )
  );
  self.clients.claim(); // Take control of all pages
});

// How long to wait for the page before using the saved copy
const PAGE_WAIT_MS = 3000;

// The page comes from the network when it can, so that a new release shows the
// first time the app is opened. The saved copy is for a poor or missing connection.
const freshPage = async (request) => {
  const cache = await caches.open(CACHE_NAME);
  const fromNetwork = fetch(request).then(response => {
    if (response.ok) cache.put('/index.html', response.clone()).catch(() => {});
    return response;
  });
  const tooSlow = new Promise(resolve => setTimeout(resolve, PAGE_WAIT_MS));
  const response = await Promise.race([fromNetwork.catch(() => undefined), tooSlow]);
  return response || (await cache.match('/index.html')) || fromNetwork;
};

const isThePage = (request) =>
  request.mode === 'navigate' && ['/', '/index.html'].includes(new URL(request.url).pathname);

// Fetch: the page from the network, anything else saved from the cache first
self.addEventListener('fetch', event => {
  if (isThePage(event.request)) {
    event.respondWith(freshPage(event.request));
    return;
  }
  event.respondWith(
    caches.match(event.request)
      .then(response => response || fetch(event.request))
  );
});
