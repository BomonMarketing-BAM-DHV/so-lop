/* Sổ lớp – service worker: lưu khung app để vẫn mở được khi mạng chậm/mất.
   Dữ liệu lớp KHÔNG lưu ở đây (đi thẳng tới API của Google). */
const CACHE = "solop-v3";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // API Google, CDN: để trình duyệt tự xử lý
  if (e.request.mode === "navigate") {
    /* Trang app: ưu tiên bản mới nhất (chờ tối đa 3 giây), mất mạng thì dùng bản đã lưu */
    e.respondWith(new Promise(resolve => {
      let done = false;
      const fallback = final => caches.match("index.html").then(r => {
        if (!done && (r || final)) { done = true; resolve(r || Response.error()); }
      });
      const t = setTimeout(() => fallback(false), 3000);
      fetch("index.html", { cache: "no-cache" }).then(r => {   /* luôn hỏi lại máy chủ, tránh bản cũ trong bộ nhớ trình duyệt */
        clearTimeout(t);
        if (r.ok) caches.open(CACHE).then(c => c.put("index.html", r.clone()));
        if (!done) { done = true; resolve(r); }
      }).catch(() => { clearTimeout(t); fallback(true); });
    }));
    return;
  }
  /* Biểu tượng, manifest: lấy bản đã lưu, tải bản mới cho lần sau */
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request).then(hit => {
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  })));
});
