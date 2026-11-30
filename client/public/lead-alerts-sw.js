/**
 * Lead alerts — push only. Shows "a lead was assigned to you" when the CRM tab is closed.
 *
 * It caches NOTHING and has no fetch handler, and it is registered under its own scope
 * (/lead-alerts-sw/), so it never controls a page. The old cache-first worker (sw.js, now a
 * tombstone) pinned devices to stale builds; this one cannot.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: 'New lead alert', body: event.data ? event.data.text() : '' }; }
  const title = d.title || 'New lead alert';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    tag: d.tag || 'lead-alert',
    renotify: true,
    requireInteraction: true,
    icon: '/logo192.png',
    badge: '/logo192.png',
    data: { link: d.link || '/follow-up-queue' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/follow-up-queue';
  const url = new URL(link, self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // This worker controls no page, so it cannot navigate one: it focuses an open CRM tab and
    // asks it to go to the lead (LeadAssignedAlert listens), or opens a new tab.
    const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (win) {
      win.postMessage({ type: 'lead-alert-open', link });
      return win.focus();
    }
    return self.clients.openWindow(url);
  })());
});
