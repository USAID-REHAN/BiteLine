// Builds src/data/geo.json: refined coordinates and a road travel-time matrix.
//
//   node scripts/build-geodata.mjs            geocode + road times
//   node scripts/build-geodata.mjs --no-geocode   keep typed coordinates, fetch road times only
//
// Sources (both free, no key): Nominatim (OpenStreetMap geocoding) and the public
// OSRM demo server (road routing on OpenStreetMap). The output is committed, so the
// app itself never depends on either service to rank facilities.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACILITIES_RAW, HELP_POINTS_RAW, REGION_BOUNDS, ZONES_RAW } from '../src/data/places.raw.ts';

const ROAD_REALISM_FACTOR = 1.3; // keep in step with src/core/constants.ts
const UA = 'biteline-hackathon-prototype/1.0';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'geo.json');
const skipGeocode = process.argv.includes('--no-geocode');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

async function getJson(url, timeoutMs = 20000) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

/** Accept a geocoder hit only if it lands close to where we already believe the place is. */
async function refine(point, query, maxKm) {
  const b = REGION_BOUNDS;
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=pk&bounded=1' +
    `&viewbox=${b.west},${b.north},${b.east},${b.south}&q=${encodeURIComponent(query)}`;
  try {
    const hits = await getJson(url);
    let best = null;
    for (const h of hits) {
      const p = { lat: Number(h.lat), lng: Number(h.lon) };
      const km = haversineKm(point, p);
      if (km <= maxKm && (!best || km < best.km)) best = { ...p, km };
    }
    return best;
  } catch (err) {
    console.warn(`  geocode failed for "${query}": ${err.message}`);
    return null;
  }
}

const points = [
  ...ZONES_RAW.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, query: `${p.name}, Punjab, Pakistan`, maxKm: 12 })),
  ...FACILITIES_RAW.map((p) => ({
    id: p.id, lat: p.lat, lng: p.lng, maxKm: 4,
    // Fictional private facilities keep their typed coordinates.
    query: p.sector === 'private' ? null : `${p.name}, Pakistan`,
  })),
  ...HELP_POINTS_RAW.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, query: null, maxKm: 0 })),
];

let refined = 0;
if (!skipGeocode) {
  console.log(`Geocoding ${points.filter((p) => p.query).length} places with Nominatim (1 request a second)...`);
  for (const p of points) {
    if (!p.query) continue;
    const hit = await refine(p, p.query, p.maxKm);
    if (hit) {
      p.lat = Number(hit.lat.toFixed(5));
      p.lng = Number(hit.lng.toFixed(5));
      refined++;
      console.log(`  ${p.id}: moved ${hit.km.toFixed(1)} km`);
    } else {
      console.log(`  ${p.id}: kept typed coordinates`);
    }
    await sleep(1100);
  }
}

// A facility sits in its town: if the hospital itself was not found, the town's refined position is better than a guess.
const zoneIds = ZONES_RAW.map((p) => p.id);
const facIds = FACILITIES_RAW.map((p) => p.id);
const coords = Object.fromEntries(points.map((p) => [p.id, [p.lat, p.lng]]));

let source = 'osrm';
let minutes; // [zone][facility]
let facMinutes; // [facility][facility]
let minPerKm = 1.9;

try {
  console.log('Fetching road travel times from OSRM...');
  const order = [...zoneIds, ...facIds];
  const coordStr = order.map((id) => `${coords[id][1]},${coords[id][0]}`).join(';');
  const dest = facIds.map((_, i) => zoneIds.length + i).join(';');
  const table = await getJson(`https://router.project-osrm.org/table/v1/driving/${coordStr}?destinations=${dest}&annotations=duration`, 60000);
  if (table.code !== 'Ok') throw new Error(table.code);
  const toMin = (sec) => (sec == null ? null : Math.round((sec / 60) * ROAD_REALISM_FACTOR * 10) / 10);
  const rows = table.durations.map((row) => row.map(toMin));
  minutes = rows.slice(0, zoneIds.length);
  facMinutes = rows.slice(zoneIds.length);

  // Calibrate the offline estimate: median minutes per straight-line km over all real pairs.
  const ratios = [];
  ZONES_RAW.forEach((zone, zi) => {
    FACILITIES_RAW.forEach((fac, fi) => {
      const km = haversineKm({ lat: coords[zone.id][0], lng: coords[zone.id][1] }, { lat: coords[fac.id][0], lng: coords[fac.id][1] });
      if (km > 5 && minutes[zi][fi] != null) ratios.push(minutes[zi][fi] / km);
    });
  });
  ratios.sort((a, b) => a - b);
  minPerKm = Number(ratios[Math.floor(ratios.length / 2)].toFixed(2));
} catch (err) {
  console.warn(`OSRM failed (${err.message}). Falling back to straight-line estimates.`);
  source = 'estimate';
  const est = (a, b) => Math.round((haversineKm({ lat: coords[a][0], lng: coords[a][1] }, { lat: coords[b][0], lng: coords[b][1] }) * minPerKm + 3) * 10) / 10;
  minutes = zoneIds.map((zid) => facIds.map((fid) => est(zid, fid)));
  facMinutes = facIds.map((a) => facIds.map((b) => (a === b ? 0 : est(a, b))));
}

// Fill any unroutable pair with the estimate so the matrix is always complete.
const fill = (rows, rowIds) =>
  rows.map((row, i) =>
    row.map((v, j) => {
      if (v != null) return v;
      const a = coords[rowIds[i]];
      const b = coords[facIds[j]];
      return Math.round((haversineKm({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] }) * minPerKm + 3) * 10) / 10;
    }),
  );
minutes = fill(minutes, zoneIds);
facMinutes = fill(facMinutes, facIds);

writeFileSync(
  OUT,
  JSON.stringify({ source, generatedAt: new Date().toISOString().slice(0, 10), realismFactor: ROAD_REALISM_FACTOR, minPerKm, coords, zoneIds, facIds, minutes, facMinutes }),
);
console.log(`Wrote ${OUT}`);
console.log(`  source: ${source}; refined coordinates: ${refined}; minutes per straight-line km: ${minPerKm}`);
