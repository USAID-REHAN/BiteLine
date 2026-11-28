import type { Facility, HelpPoint, LatLng, Zone } from '../core/types';
import geo from './geo.json';
import { DEMO_SPOTS, FACILITIES_RAW, HELP_POINTS_RAW, REGION_BOUNDS, ZONES_RAW } from './places.raw';

/** Coordinates refined from OpenStreetMap by scripts/build-geodata.mjs override the typed ones. */
const coords = geo.coords as Record<string, number[] | undefined>;
const withCoords = <T extends LatLng & { id: string }>(p: T): T => {
  const c = coords[p.id];
  return c ? { ...p, lat: c[0], lng: c[1] } : p;
};

export const FACILITIES: Facility[] = FACILITIES_RAW.map(withCoords);
export const ZONES: Zone[] = ZONES_RAW.map(withCoords);
export const HELP_POINTS: HelpPoint[] = HELP_POINTS_RAW.map(withCoords);
export { DEMO_SPOTS, REGION_BOUNDS };

export const FACILITY_BY_ID: Record<string, Facility> = Object.fromEntries(FACILITIES.map((f) => [f.id, f]));
export const ZONE_BY_ID: Record<string, Zone> = Object.fromEntries(ZONES.map((z) => [z.id, z]));

export const TEHSILS: string[] = [...new Set(ZONES.map((z) => z.tehsil))];

/** Where the travel times came from: 'osrm' (road network) or 'estimate' (straight-line fallback). */
export const TRAVEL_SOURCE = geo.source as 'osrm' | 'estimate';
export const TRAVEL_GENERATED_AT = geo.generatedAt;
