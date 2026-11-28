/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Writes dist/sw.js after the build with the full list of built files, so the
 * app shell, first-aid content and the solver all work with no network.
 */
function offlineServiceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'biteline-offline-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          // The solver and legacy fonts are cached on first use instead, so a phone on a slow
          // connection is not made to download the district office's 4 MB solver.
          // So are the district office and the live-room client: nobody in an emergency needs them.
          else if (name !== 'sw.js' && !/\.(wasm|woff)$/.test(name) && !/^(mqtt|highs|Officer)[.-]/.test(name)) files.push('./' + relative(outDir, full).replace(/\\/g, '/'));
        }
      };
      walk(outDir);
      const version = createHash('sha1').update(files.join('|')).digest('hex').slice(0, 10);
      const sw = `// Generated at build time. Do not edit.
const CACHE = 'biteline-${version}';
const TILES = 'biteline-tiles';
const PRECACHE = ${JSON.stringify(['./', ...files])};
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
`;
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offlineServiceWorker()],
  build: { target: 'es2022' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
