// Generated at build time. Do not edit.
const CACHE = 'biteline-2eb9a0f26d';
const TILES = 'biteline-tiles';
const PRECACHE = ["./","./assets/browser-D-CHJwJ6.js","./assets/chrome-CB4bPAgh.js","./assets/Demo-BhTmHdkj.js","./assets/Facility-BfiCvQsc.js","./assets/index-DKqhsM70.js","./assets/index-DWA-jwuI.css","./assets/Landing-DeECl5bP.js","./assets/noto-nastaliq-urdu-arabic-400-normal-BVDOj1dq.woff2","./assets/noto-nastaliq-urdu-arabic-700-normal-CV4fHIsl.woff2","./assets/overpass-cyrillic-ext-wght-normal-B1PfurAb.woff2","./assets/overpass-cyrillic-wght-normal-Bb0oHPsy.woff2","./assets/overpass-latin-ext-wght-normal-DvafStyF.woff2","./assets/overpass-latin-wght-normal-qAR8M_co.woff2","./assets/overpass-vietnamese-wght-normal-BfgOsjc9.woff2","./assets/RegionMap-Ds4Udj8m.css","./assets/RegionMap-UQsMEPKu.js","./assets/snowflake-DcAYtJY2.js","./assets/truck-Dg_YrjQ2.js","./assets/__vite-browser-external-ccmG_d1Y.js","./icon.svg","./index.html","./manifest.webmanifest"];
// Hosts often send "Vary: Origin". A module script request carries an Origin header and the
// precache request did not, so without ignoreVary the cached script is never found offline.
const MATCH = { ignoreSearch: true, ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('biteline-') && k !== CACHE && k !== TILES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && req.mode === 'navigate') {
    // The page itself: network first, so a redeploy reaches everyone on their next visit.
    // The cached copy is only for when there is no network.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match(req, MATCH).then((hit) => hit || caches.match('./index.html', MATCH))),
    );
  } else if (url.origin === self.location.origin) {
    // Built files have content hashes in their names, so a cached copy is never out of date.
    event.respondWith(
      caches.match(req, MATCH).then(
        (hit) =>
          hit ||
          fetch(req)
            .then((res) => {
              if (res.ok) {
                const copy = res.clone();
                caches.open(CACHE).then((c) => c.put(req, copy));
              }
              return res;
            })
            .catch(() => caches.match('./index.html', MATCH)),
      ),
    );
  } else if (url.hostname.endsWith('tile.openstreetmap.org')) {
    // Map tiles: keep what the user has already seen so the map survives a dropped connection.
    event.respondWith(
      caches.open(TILES).then((c) =>
        c.match(req, MATCH).then((hit) => hit || fetch(req).then((res) => { c.put(req, res.clone()); return res; })),
      ),
    );
  }
});
