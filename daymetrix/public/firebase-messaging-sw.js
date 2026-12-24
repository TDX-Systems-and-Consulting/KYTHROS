// DayMetrix service worker: makes the app installable and shows push notifications.
importScripts('/__/firebase/10.14.1/firebase-app-compat.js');
importScripts('/__/firebase/10.14.1/firebase-messaging-compat.js');
importScripts('/__/firebase/init.js');
const messaging = firebase.messaging();
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => {
    const j = cs.find((c) => new URL(c.url).pathname.startsWith('/jaxed')); // notifications come from the Jaxed Crew
    return j ? j.focus() : self.clients.openWindow('/jaxed/');
  }));
});
