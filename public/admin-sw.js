/* Background script for the admin app: shows a notification for every new order,
   and opens the orders screen when it's tapped. (iPhone requires that every push
   shows a notification, so this always shows one.) */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(msg.title || 'New order', {
    body: msg.body || 'Open the app to see it.',
    tag: msg.tag,
    renotify: !!msg.tag,
    icon: '/icons/admin-192.png',
    badge: '/icons/admin-192.png',
    data: { url: msg.url || '/admin#orders' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/admin#orders', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = open.find((c) => new URL(c.url).pathname.startsWith('/admin'));
    if (win) { await win.focus(); win.postMessage({ type: 'refresh-orders' }); return; }
    await self.clients.openWindow(url);
  })());
});
