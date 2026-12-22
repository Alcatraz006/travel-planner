/* Local PWA. Version every shell change and keep old asset paths intact while older clients exist. */
"use strict";
const PREFIX="travel-planner-shell-";
const CACHE=PREFIX+"v1";
const OFFLINE="/pwa/offline-v1.html";
const ASSETS=new Map([
  [OFFLINE,"text/html"],["/pwa/offline-v1.css","text/css"],["/pwa/offline-v1.js","javascript"],
  ["/pwa/icon-192-v1.png","image/png"],["/pwa/icon-512-v1.png","image/png"],
  ["/pwa/icon-maskable-512-v1.png","image/png"],["/pwa/apple-touch-180-v1.png","image/png"],
]);
const absolute=path=>new URL(path,self.location.origin).href;
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    // Only exact, same-origin, versioned, anonymous first-party assets; never runtime response caching.
    const entries=await Promise.all(Array.from(ASSETS,async([path,type])=>{
      const request=new Request(absolute(path),{credentials:"omit",cache:"reload",redirect:"error"});
      const response=await fetch(request);
      if(!response.ok||response.redirected||response.url!==request.url||!(response.headers.get("content-type")??"").includes(type))throw Error("Offline shell asset invalid");
      return [request,response];
    }));
    const cache=await caches.open(CACHE);
    await Promise.all(entries.map(([request,response])=>cache.put(request,response)));
    // No skipWaiting: never replace an active worker while existing tabs use it.
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    // Activation occurs after old tabs release the worker. Only our own versioned caches are removed.
    for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
function publicNavigation(path){
  return path==="/"||path==="/explore"||path==="/trips"||/^\/regions\/[0-9a-f-]+(?:\/places\/[0-9a-f-]+)?$/i.test(path)||
    /^\/trips\/[0-9a-f-]+\/(?:method|places|selection|setup|generating|visual)$/i.test(path);
}
function unavailable(){
  return new Response("Fitur ini memerlukan koneksi. Coba lagi setelah jaringan kembali.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"}});
}
self.addEventListener("fetch",event=>{
  const request=event.request,url=new URL(request.url);
  if(url.origin!==self.location.origin||request.method!=="GET")return;
  if(!url.search&&!url.hash&&ASSETS.has(url.pathname)&&!request.headers.has("authorization")&&!request.headers.has("range")){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE),cached=await cache.match(absolute(url.pathname));
      return cached??fetch(request,{cache:"no-store"});
    })());return;
  }
  // Dynamic requests (including RSC, API, account/share tokens) are network-only and never inserted into CacheStorage.
  if(request.mode==="navigate"){
    event.respondWith((async()=>{
      try{return await fetch(request,{cache:"no-store"});}
      catch{
        if(publicNavigation(url.pathname)){
          const cache=await caches.open(CACHE),shell=await cache.match(absolute(OFFLINE));
          if(shell)return shell;
        }
        return unavailable();
      }
    })());
  }else if(url.pathname.startsWith("/api/")||url.pathname.startsWith("/share/")||url.pathname.startsWith("/trips")||url.pathname.startsWith("/account")||url.pathname.startsWith("/auth")||request.headers.has("rsc")){
    // No fake success and no queue/replay of network mutations.
    event.respondWith(fetch(request,{cache:"no-store"}));
  }
});
