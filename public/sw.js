const CACHE='stillwell-shell-v1';
const shell=['/mobile/','/styles.css','/app.js','/icons.js','/ui.js','/views.js','/native.js','/assets/dm-sans.woff2','/assets/fraunces.woff2','/assets/icon.png','/assets/hero.webp'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('stillwell-shell-') && key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if (url.origin!==self.location.origin || event.request.method!=='GET' || url.pathname.startsWith('/api/')) return;
  if (event.request.mode==='navigate' && url.pathname.startsWith('/mobile')) {
    event.respondWith(fetch(event.request).catch(()=>caches.match('/mobile/')));
  } else if (shell.includes(url.pathname)) {
    event.respondWith(fetch(event.request).catch(()=>caches.match(url.pathname)));
  }
});
