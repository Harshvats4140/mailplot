const cacheName = 'mailpilot-public-v1';
const assets = ['assets/mark.svg','assets/icon-192.png','assets/skyline.webp','css/brand.css','css/landing.css','css/foundation.css','landing.html'];
const urls = assets.map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(urls))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(k=>k.startsWith('mailpilot-public-') && k!==cacheName).map(k=>caches.delete(k))
))));
self.addEventListener('fetch',event=>{
  const request = event.request;
  if (request.method !== 'GET') return;
  if (urls.includes(request.url)) {
    event.respondWith(fetch(request).catch(()=>caches.match(request)));
  } else if (request.mode === 'navigate' && !new URL(request.url).pathname.includes('/api/')) {
    event.respondWith(fetch(request).catch(()=>new Response(
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>MailPilot offline</title><main style="margin:15vh auto;max-width:410px;padding:24px;font:17px system-ui;color:#162849"><h1>You’re offline</h1><p>Reconnect to open your campaigns. Your workspace needs a connection to sync changes and send email.</p><a href="">Try again</a></main>',
      {headers:{'Content-Type':'text/html;charset=utf-8'}})));
  }
});
