/* Keeps the app on the device. Each store is named after what is in it, so an update replaces only what has changed. */
const CORE = 'realms-core-0864045183', READER = 'realms-reader-c8c20eeb4b';
const FILES = ["LICENSES.txt", "app.js", "cards.js", "emblems.js", "engine.js", "fonts.css", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512-maskable.png", "icons/icon-512.png", "index.html", "manifest.webmanifest", "scan/LICENSES.txt", "scan/camera.css", "scan/camera.js", "style.css", "text.js", "web.js"];
const SCAN = ["scan/find.onnx", "scan/letters.txt", "scan/ort.wasm", "scan/read.onnx", "scan/worker.js"];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const store = await caches.open(CORE);
  await store.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('realms-') && name !== CORE && name !== READER) await caches.delete(name);
  await self.clients.claim();
})()));

/* The card reader is large, so it is fetched when it is wanted. */
self.addEventListener('message', (e) => {
  if (e.data === 'reader') e.waitUntil((async () => {
    const store = await caches.open(READER);
    for (const f of SCAN) {
      if (await store.match(f)) continue;
      const r = await fetch(f);
      if (r.status === 200) await store.put(f, r);
    }
  })().catch(() => { /* no network now: next time */ }));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), base = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const file = url.pathname.slice(base.pathname.length) || 'index.html';
  const name = FILES.includes(file) ? CORE : SCAN.includes(file) ? READER : null;
  if (name) e.respondWith(answer(name, file, e));
});
async function answer(name, file, e) {
  const store = await caches.open(name), kept = await store.match(file);
  if (kept) return kept;
  const r = await fetch(e.request);
  if (r.status === 200 && !r.redirected) e.waitUntil(store.put(file, r.clone()).catch(() => {}));
  return r;
}
