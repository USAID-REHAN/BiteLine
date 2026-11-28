import { describe, expect, it } from 'vitest';
import { FACILITIES, FACILITY_BY_ID, ZONES, ZONE_BY_ID } from '../data/places';
import { estimateMinutes, haversineKm, nearestZone, regionContains, travelFromPoint, zoneToFacilityMin } from './geo';

describe('haversineKm', () => {
  it('puts Rawalpindi and Gujar Khan 40 to 55 km apart', () => {
    const km = haversineKm(FACILITY_BY_ID.dhq_rwp, FACILITY_BY_ID.thq_gk);
    expect(km).toBeGreaterThan(40);
    expect(km).toBeLessThan(55);
  });
});

describe('estimateMinutes', () => {
  it('grows with distance', () => {
    const origin = { lat: 33.6, lng: 73.0 };
    expect(estimateMinutes(origin, { lat: 33.6, lng: 73.3 })).toBeGreaterThan(estimateMinutes(origin, { lat: 33.6, lng: 73.1 }));
  });
  it('is a small finite number for the same point', () => {
    const t = estimateMinutes({ lat: 33.6, lng: 73.0 }, { lat: 33.6, lng: 73.0 });
    expect(Number.isFinite(t)).toBe(true);
    expect(t).toBeLessThan(5);
  });
});

describe('regionContains', () => {
  it('includes Murree and excludes Karachi', () => {
    expect(regionContains(ZONE_BY_ID.z_murree)).toBe(true);
    expect(regionContains({ lat: 24.86, lng: 67.0 })).toBe(false);
  });
});

describe('road-time matrix', () => {
  it('gives every zone a finite time to every facility', () => {
    for (const zone of ZONES) {
      for (const f of FACILITIES) {
        const t = zoneToFacilityMin(zone.id, f.id);
        expect(Number.isFinite(t)).toBe(true);
        expect(t).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it('knows the hill road from Kotli Sattian to Rawalpindi is far slower than its distance suggests', () => {
    expect(zoneToFacilityMin('z_kotli', 'bbh')).toBeGreaterThan(80);
    expect(zoneToFacilityMin('z_kotli', 'thq_kotli')).toBeLessThan(15);
  });
});

describe('travelFromPoint', () => {
  it('works offline for a point between towns and keeps near things near', () => {
    const spot = { lat: 33.33, lng: 72.815 }; // field near Chakri
    const t = travelFromPoint(spot);
    expect(Object.keys(t)).toHaveLength(FACILITIES.length);
    expect(t.rhc_chakri).toBeLessThan(t.dhq_rwp);
    expect(t.rhc_chakri).toBeLessThan(25);
    expect(nearestZone(spot).zone.id).toBe('z_chakri');
  });
});
