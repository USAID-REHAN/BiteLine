import geo from '../data/geo.json';
import { FACILITIES, REGION_BOUNDS, ZONES } from '../data/places';
import { ROAD_REALISM_FACTOR } from './constants';
import type { LatLng, Zone } from './types';

const zoneIndex: Record<string, number> = Object.fromEntries(geo.zoneIds.map((id, i) => [id, i]));
const facIndex: Record<string, number> = Object.fromEntries(geo.facIds.map((id, i) => [id, i]));

/** Median road minutes per straight-line km across the region, measured from the road-time matrix. */
export const MIN_PER_KM: number = geo.minPerKm;

const EARTH_RADIUS_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** "lng,lat" with five decimals (about 1 m), the coordinate format OSRM expects. */
const lngLat = (p: LatLng) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(s));
}

/** Offline travel estimate between any two points: straight-line distance at the region's typical road pace. */
export function estimateMinutes(a: LatLng, b: LatLng): number {
  return Math.round(haversineKm(a, b) * MIN_PER_KM + 2);
}

/** Road minutes from a demand zone to a facility (precomputed). */
export function zoneToFacilityMin(zoneId: string, facilityId: string): number {
  return geo.minutes[zoneIndex[zoneId]][facIndex[facilityId]];
}

/** Road minutes between two facilities (precomputed). */
export function facilityToFacilityMin(a: string, b: string): number {
  return a === b ? 0 : geo.facMinutes[facIndex[a]][facIndex[b]];
}

export function nearestZone(p: LatLng): { zone: Zone; km: number } {
  let best = ZONES[0];
  let bestKm = Infinity;
  for (const zone of ZONES) {
    const km = haversineKm(p, zone);
    if (km < bestKm) {
      best = zone;
      bestKm = km;
    }
  }
  return { zone: best, km: bestKm };
}

export function regionContains(p: LatLng): boolean {
  const b = REGION_BOUNDS;
  return p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
}

/**
 * Travel minutes from any point to every facility, with no network.
 * Near a known town we reuse that town's real road times plus the short local leg,
 * kept within sane bounds of the straight-line estimate. Elsewhere we estimate.
 */
export function travelFromPoint(p: LatLng): Record<string, number> {
  const { zone, km } = nearestZone(p);
  const nearTown = km <= 8;
  const hill = zone.terrain === 'hill';
  // The local leg and the upper bound depend only on the nearest town, so work them out once.
  const localLeg = km * MIN_PER_KM * (hill ? 3 : 1);
  const capFactor = hill ? 3 : 1.35;
  const out: Record<string, number> = {};
  for (const f of FACILITIES) {
    const direct = estimateMinutes(p, f);
    if (nearTown) {
      const viaTown = zoneToFacilityMin(zone.id, f.id) + localLeg;
      out[f.id] = Math.round(Math.min(Math.max(viaTown, direct * 0.7), direct * capFactor + 4));
    } else {
      out[f.id] = direct;
    }
  }
  return out;
}

/**
 * Live road times from the patient's exact position (one small request to the public OSRM server).
 * Resolves to null on any failure so callers keep the offline estimate.
 */
export async function fetchRoadTimes(p: LatLng, timeoutMs = 4000): Promise<Record<string, number> | null> {
  try {
    const coords = [p, ...FACILITIES].map(lngLat).join(';');
    const res = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&annotations=duration`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { code: string; durations?: (number | null)[][] };
    const row = data.durations?.[0];
    if (data.code !== 'Ok' || !row) return null;
    const out: Record<string, number> = {};
    FACILITIES.forEach((f, i) => {
      const sec = row[i + 1];
      out[f.id] = sec == null ? estimateMinutes(p, f) : Math.max(1, Math.round((sec / 60) * ROAD_REALISM_FACTOR));
    });
    return out;
  } catch {
    return null;
  }
}

/** Road geometry for drawing the route. Resolves to null on any failure; callers draw a straight line. */
export async function fetchRoute(from: LatLng, to: LatLng, timeoutMs = 4000): Promise<[number, number][] | null> {
  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${lngLat(from)};${lngLat(to)}?overview=simplified&geometries=geojson`,
      { signal: AbortSignal.timeout(timeoutMs) },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { code: string; routes?: { geometry: { coordinates: [number, number][] } }[] };
    const line = data.routes?.[0]?.geometry.coordinates;
    if (data.code !== 'Ok' || !line) return null;
    return line.map(([lng, lat]) => [lat, lng]);
  } catch {
    return null;
  }
}