const C="coa-v96",F=["./","index.html","viewer.html","manifest.json"];
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)))});
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=C).map(x=>caches.delete(x))))));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET"||e.request.url.includes("curseofaros.com")||e.request.url.includes("discord"))return;e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))});
