'use strict';
// Ikegami Scan Web beta-1.04 — cache only the static app, never case inputs or camera frames.
const VERSION = 'beta-1.04';
const INDEX = new URL('index.html', self.registration.scope).href;
const ASSETS = ['manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'].map(f=>new URL(f,self.registration.scope).href);
const ROOT = new URL(self.registration.scope);
const PREFIX = 'sei-scan-shell:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const MARKER = 'name="sei-scan-version" content="' + VERSION + '"';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(INDEX, {cache:'no-store'});
    if (!response.ok || !(await response.clone().text()).includes(MARKER)) {
      throw new Error('App version does not match worker; retry after deployment.');
    }
    const cache = await caches.open(CACHE);
    const assets = await Promise.all(ASSETS.map(async url=>{
      const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error('Static asset missing: '+url);return [url,r];
    }));
    for(const [url,r] of assets)await cache.put(url,r);
    await cache.put(INDEX, response);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'SEI_OFFLINE_STATUS' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let cached = false;
    try { cached = (await Promise.all([INDEX,...ASSETS].map(url=>caches.match(url,{cacheName:CACHE})))).every(Boolean); } catch (_) {}
    event.ports[0].postMessage({version:VERSION,cached});
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (ASSETS.includes(request.url)) {
    event.respondWith((async()=> (await caches.match(request.url,{cacheName:CACHE})) || fetch(request))());return;
  }
  if(request.mode !== 'navigate')return;
  const url = new URL(request.url);
  if (url.origin !== ROOT.origin || ![ROOT.pathname,new URL(INDEX).pathname].includes(url.pathname)) return;
  // Network first for updates; fall back to the known versioned static shell.
  event.respondWith((async () => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 5000);
    try {
      const response = await fetch(request,{cache:'no-store',signal:abort.signal});
      if (response.status < 500) return response;
      throw new Error('Server error');
    } catch (_) {
      const saved = await caches.match(INDEX,{cacheName:CACHE});
      return saved || new Response('Ikegami Scan: オフライン用データがありません。通信を再開して開き直してください。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    } finally { clearTimeout(timer); }
  })());
});
