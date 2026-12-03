// Offline mode: keeps a copy of the app's files on the device.
// When you change any file of the app, raise the number in CACHE so phones pick up the new version.

const CACHE = 'goal-tracker-v4';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/backup.js',
  'js/confetti.js',
  'js/dates.js',
  'js/editor.js',
  'js/food.js',
  'js/logic.js',
  'js/motivation.js',
  'js/nav.js',
  'js/photo.js',
  'js/schema.js',
  'js/sheet.js',
  'js/steps.js',
  'js/store.js',
  'js/util.js',
  'js/views/calendar.js',
  'js/views/day.js',
  'js/views/settings.js',
  'js/views/stats.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Answer from the saved copy straight away (fast, works offline),
// and fetch a fresh copy in the background for the next time the app opens.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const fresh = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request.url.split('?')[0], response.clone());
          return response;
        })
        .catch(() => cached || (request.mode === 'navigate' ? cache.match('index.html') : Response.error()));
      return cached || fresh;
    }),
  );
});
