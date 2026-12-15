/* Fibonacci Management PWA – application shell only. Clinical records are never cached. */
const CACHE='fib-pwa-shell-2026-12-v1';
const STATIC=['/manifest.webmanifest','/install.js','/shared-client.js','/offline.html','/icons/favicon.svg','/icons/icon-192.png','/icons/icon-512.png','/icons/apple-touch-icon.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(STATIC)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(Promise.all([
    caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('fib-pwa-')&&key!==CACHE).map(key=>caches.delete(key)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(url.pathname.startsWith('/api/'))return;
  if(req.mode==='navigate'){
    event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>caches.match('/offline.html')));
    return;
  }
  if(STATIC.includes(url.pathname)){
    event.respondWith(caches.open(CACHE).then(async cache=>{
      const cached=await cache.match(url.pathname);
      const network=fetch(req).then(res=>{if(res.ok)cache.put(url.pathname,res.clone());return res}).catch(()=>null);
      return cached||(await network)||new Response('Indisponível',{status:503});
    }));
  }
});