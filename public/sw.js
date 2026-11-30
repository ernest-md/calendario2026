// Solo se cachea la interfaz. Los recuerdos privados siempre vienen del servidor.
const CACHE='en-shell-v3';
const SHELL=['/style.css','/app.js','/icon.svg','/collage.js'];
self.addEventListener('install', e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)));self.skipWaiting();});
self.addEventListener('activate', e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET' && SHELL.includes(new URL(e.request.url).pathname))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));});
