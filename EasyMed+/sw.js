const CACHE_NAME = "easy-med-plus-v6";
const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icons/icon.svg",
  "./data/en.json",
  "./data/kn.json",
  "./data/symptoms.json",
  "./data/facilities.json",
  "./data/facilities_template.csv",
  "./audio/manifest.json",
  "./tools/check_translations.js",
  "./tools/csv_to_facilities_json.js",
  "./audio/en/README.txt",
  "./audio/kn/README.txt"
];
const CONTENT_FILES = [
  "./data/en.json", "./data/kn.json", "./data/symptoms.json", "./data/facilities.json",
  "./audio/manifest.json"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (new URL(request.url).pathname.endsWith(".mp3")) {
    event.respondWith(audioResponse(request));
    return;
  }
  event.respondWith(caches.match(request).then(cached => {
    if (cached) return cached;
    return fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    });
  }));
});

async function audioResponse(request) {
  const cache = await caches.open(CACHE_NAME);
  const url = new URL(request.url);
  const cached = await cache.match(url.href);
  if (cached) return request.headers.has("Range") ? rangedResponse(cached, request.headers.get("Range")) : cached;

  const headers = new Headers(request.headers);
  headers.delete("Range");
  const fullRequest = new Request(request, { headers });
  const response = await fetch(fullRequest);
  if (response.ok && response.status === 200) {
    await cache.put(url.href, response.clone());
    if (request.headers.has("Range")) return rangedResponse(response, request.headers.get("Range"));
  }
  return response;
}

async function rangedResponse(response, rangeHeader) {
  if (!rangeHeader) return response;
  const blob = await response.blob();
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${blob.size}`, "Accept-Ranges": "bytes" }
    });
  }
  const suffixLength = match[1] ? null : Number(match[2]);
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - suffixLength);
  const end = match[2] && match[1] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
  if (start >= blob.size || start > end) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${blob.size}`, "Accept-Ranges": "bytes" }
    });
  }
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", `bytes ${start}-${end}/${blob.size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers });
}

self.addEventListener("message", event => {
  if (!event.data || event.data.type !== "CHECK_CONTENT") return;
  event.waitUntil(refreshContent());
});

async function refreshContent() {
  const cache = await caches.open(CACHE_NAME);
  let changed = false;
  for (const path of CONTENT_FILES) {
    try {
      const url = new URL(path, self.registration.scope);
      const response = await fetch(url.href, { cache: "no-store" });
      if (!response.ok) continue;
      const previous = await cache.match(url.href);
      const nextText = await response.clone().text();
      const previousText = previous ? await previous.clone().text() : "";
      if (nextText !== previousText) changed = true;
      await cache.put(url.href, response);
    } catch (error) {
      // Offline refresh failures leave the existing cached content untouched.
    }
  }
  if (changed) {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    clients.forEach(client => client.postMessage({ type: "CONTENT_UPDATED" }));
  }
}
