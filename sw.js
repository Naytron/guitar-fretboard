/*
 * Offline support. Network first, so every visit gets the latest deploy; each
 * response refreshes the cache, which answers when there is no connection.
 * FILES must list every public page asset (scripts/test.mjs checks it against the build).
 */
const CACHE = 'fretboard-lab-v1';
const FILES = [
  './',
  'index.html',
  'chords.html',
  'progressions.html',
  'modes.html',
  'quiz.html',
  'quiz.css',
  'quiz.engine.js',
  'quiz.js',
  'lessons.css',
  'lessons.js',
  'lessons.ui.js',
  'page-state.js',
  'playback.js',
  'practice-layout.js',
  'les-paul.svg',
  'styles.css',
  'theme.js',
  'app.js',
  'fretboard.engine.js',
  'fretboard.js',
  'chords.js',
  'chord-fretboard.js',
  'progressions.js',
  'manifest.webmanifest',
  'icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('version.json')) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      // Shared links carry a query string; offline, serve the cached page for that path.
      .catch(() => caches.match(request, { ignoreSearch: true })),
  );
});
