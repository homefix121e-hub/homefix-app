importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAmWLiqobfnYfq0JvR2u_oEwF8lqrqxUZ8",
  authDomain: "homefix-11eab.firebaseapp.com",
  projectId: "homefix-11eab",
  storageBucket: "homefix-11eab.firebasestorage.app",
  messagingSenderId: "634792327709",
  appId: "1:634792327709:web:7f6316b278751514e464f4",
  measurementId: "G-Z1PCGR0NQW"
});

const messaging = firebase.messaging();
messaging.onBackgroundMessage(payload => {
  const title = payload.notification?.title || payload.data?.title || 'Home Fix';
  const body = payload.notification?.body || payload.data?.body || 'يوجد تحديث جديد في لوحة الإدارة.';
  self.registration.showNotification(title, {
    body,
    icon: './assets/homefix-logo.jpg',
    badge: './assets/homefix-logo.jpg',
    tag: payload.data?.tag || 'homefix-admin',
    data: { url: payload.data?.url || './admin.html' }
  });
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './admin.html', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if (new URL(client.url).origin === self.location.origin) {
        client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});

const CACHE='homefix-v7';
const FILES=[
  './','./index.html','./admin.html','./styles.css','./customer.js',
  './admin.js','./firebase-config.js','./manifest.json',
  './assets/homefix-logo.jpg','./assets/homefix-home.jpg'
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
});
