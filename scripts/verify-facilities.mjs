// Checks the public facility list against OpenStreetMap (Nominatim).
//
//   node scripts/verify-facilities.mjs
//
// For each public facility it searches several spellings and reports the closest
// health-related OpenStreetMap feature near the facility's town. The result is written
// to src/data/facility-check.json and summarised on screen. Nothing else is changed:
// a person decides what to do with a facility OpenStreetMap does not know.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACILITIES_RAW, REGION_BOUNDS } from '../src/data/places.raw.ts';

const UA = 'biteline-hackathon-prototype/1.0';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'facility-check.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function km(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

async function search(q) {
  const b = REGION_BOUNDS;
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=pk&bounded=1&addressdetails=0' +
    `&viewbox=${b.west},${b.north},${b.east},${b.south}&q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

const HEALTH = new Set(['hospital', 'clinic', 'doctors', 'health_post', 'healthcare', 'centre']);

/** A nearby hospital is not a match unless its name says it is the same kind of public facility. */
function sameFacility(f, osmName) {
  const n = osmName.toLowerCase();
  if (/^THQ/i.test(f.name)) return /thq|tehsil head|civil hospital|government hospital|govt/.test(n);
  if (/^DHQ/i.test(f.name)) return /dhq|district head|civil hospital/.test(n);
  if (/^RHC/i.test(f.name)) return /rhc|rural health/.test(n);
  return f.name.toLowerCase().split(' ').slice(0, 2).every((w) => n.includes(w));
}

/** Spellings people use for the same place. */
function variants(f) {
  const town = f.name.replace(/^(THQ Hospital|DHQ Hospital|RHC)\s+/i, '');
  const out = [f.name];
  if (/^THQ/i.test(f.name)) out.push(`Tehsil Headquarter Hospital ${town}`, `THQ ${town}`, `Civil Hospital ${town}`, `hospital ${town}`);
  else if (/^DHQ/i.test(f.name)) out.push(`District Headquarter Hospital ${town}`, `DHQ ${town}`, `hospital ${town}`);
  else if (/^RHC/i.test(f.name)) out.push(`Rural Health Centre ${town}`, `Rural Health Center ${town}`, `hospital ${town}`);
  else out.push(`${f.name} Rawalpindi`);
  return out;
}

const results = [];
for (const f of FACILITIES_RAW.filter((x) => x.sector === 'public')) {
  let best = null;
  for (const q of variants(f)) {
    const hits = await search(q);
    await sleep(1100);
    for (const h of hits) {
      if (!(h.category === 'amenity' || h.category === 'healthcare') || !HEALTH.has(h.type)) continue;
      const d = km(f, { lat: Number(h.lat), lng: Number(h.lon) });
      const osmName = h.name || h.display_name.split(',')[0];
      if (d <= 4 && sameFacility(f, osmName) && (!best || d < best.km)) best = { name: osmName, lat: Number(Number(h.lat).toFixed(5)), lng: Number(Number(h.lon).toFixed(5)), km: Number(d.toFixed(1)), query: q, type: h.type };
    }
    if (best && best.km < 1.5) break;
  }
  results.push({ id: f.id, name: f.name, typed: [f.lat, f.lng], osm: best });
  console.log(best ? `FOUND   ${f.id.padEnd(14)} ${f.name}  ->  "${best.name}" (${best.type}), ${best.km} km from typed position` : `MISSING ${f.id.padEnd(14)} ${f.name}`);
}

writeFileSync(OUT, JSON.stringify({ checkedAt: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap Nominatim', results }, null, 1));
const found = results.filter((r) => r.osm).length;
console.log(`\n${found} of ${results.length} public facilities matched a health facility in OpenStreetMap. Wrote ${OUT}`);
