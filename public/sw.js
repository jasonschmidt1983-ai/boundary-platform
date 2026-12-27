// Boundary service worker: shows team alerts and opens the app when one is tapped.
// Keeps a copy of the app itself on the phone so Boundary still opens with poor or no signal.
// Team information is cached separately by the app; nothing from the database is stored here.
const SHELL = 'boundary-shell-v8';
const CORE = ['./', './index.html', './manifest.webmanifest', './logo.svg', './icon-192-v2.png', './apple-touch-icon-v2.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(CORE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('boundary-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // database and other sites: always live
  if (req.cache === 'no-store') return; // the check for a new version must see the live page
  if (req.mode === 'navigate') {
    // Pages: try the network first so updates arrive; fall back to the saved copy when offline.
    event.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(SHELL).then((c) => c.put('./index.html', copy)); return res; })
      .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    return;
  }
  // App files (scripts, styles, icons): use the saved copy, refresh it in the background.
  event.respondWith(caches.match(req).then((cached) => {
    const fresh = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); } return res; }).catch(() => cached);
    return cached || fresh;
  }));
});
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = 'Boundary';
  event.waitUntil(self.registration.showNotification(title, {
    body: 'Open Boundary to view your latest update.',
    icon: 'icon-192-v2.png',
    badge: 'icon-192-v2.png',
    data: { url: self.registration.scope },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
