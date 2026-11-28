import { describe, expect, it } from 'vitest';
import { buildAlerts, stockAfterMoves, suggestTransfers, targetVials, type TransferSite } from './transfers';
import type { Facility, FacilityState } from './types';

const NOW = Date.UTC(2026, 10, 28, 9, 0, 0);
const HOUR = 3_600_000;

const SITES: TransferSite[] = [
  { id: 'hub', eligible: true },
  { id: 'town', eligible: true },
  { id: 'hill', eligible: true },
  { id: 'clinic', eligible: false, why: 'no_doctor' },
  { id: 'warm', eligible: false, why: 'fridge' },
];
const DIST: Record<string, number> = { 'hub|town': 40, 'hub|hill': 90, 'town|hill': 60, 'clinic|town': 10, 'clinic|hub': 45, 'clinic|hill': 70, 'warm|hill': 20, 'warm|hub': 80, 'warm|town': 50 };
const between = (a: string, b: string) => (a === b ? 0 : (DIST[`${a}|${b}`] ?? DIST[`${b}|${a}`] ?? 120));

const apply = (current: Record<string, number>, moves: { from: string; to: string; vials: number }[]) => {
  const next = { ...current };
  for (const m of moves) {
    next[m.from] -= m.vials;
    next[m.to] = (next[m.to] ?? 0) + m.vials;
  }
  return next;
};

describe('targetVials', () => {
  it('turns courses into vials, with no stray vials sent anywhere', () => {
    expect(targetVials({ hub: 3, town: 1, none: 0 })).toEqual({ hub: 30, town: 10 });
  });
});

describe('stockAfterMoves', () => {
  it('takes from one site and adds to the other', () => {
    expect(stockAfterMoves({ a: 30, b: 0 }, [{ from: 'a', to: 'b', vials: 20 }])).toEqual({ a: 10, b: 20 });
  });
});

describe('suggestTransfers', () => {
  const current = { hub: 60, town: 0, hill: 0, clinic: 7, warm: 3 };
  const target = targetVials({ hub: 4, town: 2, hill: 1 });
  const total = (stock: Record<string, number>) => Object.values(stock).reduce((a, b) => a + b, 0);

  it('conserves stock and never takes more than a site holds', () => {
    const moves = suggestTransfers(current, target, SITES, between);
    const after = apply(current, moves);
    expect(total(after)).toBe(total(current));
    for (const v of Object.values(after)) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('empties sites that cannot give the medicine safely, and says why', () => {
    const moves = suggestTransfers(current, target, SITES, between);
    const after = apply(current, moves);
    expect(after.clinic).toBe(0);
    expect(after.warm).toBe(0);
    expect(moves.filter((m) => m.from === 'clinic').every((m) => m.reason === 'no_doctor')).toBe(true);
    expect(moves.filter((m) => m.from === 'warm').every((m) => m.reason === 'fridge')).toBe(true);
    expect(moves.filter((m) => m.from === 'hub').every((m) => m.reason === 'rebalance')).toBe(true);
  });

  it('sends at-risk stock to the nearest site that needs it, as one lot', () => {
    const moves = suggestTransfers(current, target, SITES, between);
    expect(moves.filter((m) => m.from === 'warm')).toEqual([expect.objectContaining({ to: 'hill', vials: 3 })]);
    expect(moves.filter((m) => m.from === 'clinic')).toEqual([expect.objectContaining({ to: 'town', vials: 7 })]);
  });

  it('moves stock between working sites only in whole courses, never less than one', () => {
    const moves = suggestTransfers({ a: 151, b: 0, c: 8, d: 0 }, targetVials({ a: 2, b: 7, c: 3, d: 1 }), [
      { id: 'a', eligible: true }, { id: 'b', eligible: true }, { id: 'c', eligible: true }, { id: 'd', eligible: true },
    ], () => 30);
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) {
      expect(m.vials % 10).toBe(0);
      expect(m.vials).toBeGreaterThanOrEqual(10);
    }
  });

  it('restocks a site from one store that can cover all of it, rather than several nearer ones', () => {
    const d: Record<string, number> = { 'dest|near': 10, 'dest|far': 50, 'far|near': 45 };
    const dist = (a: string, b: string) => (a === b ? 0 : (d[`${a}|${b}`] ?? d[`${b}|${a}`]));
    const sites: TransferSite[] = [{ id: 'near', eligible: true }, { id: 'far', eligible: true }, { id: 'dest', eligible: true }];
    const moves = suggestTransfers({ near: 20, far: 60, dest: 0 }, targetVials({ near: 1, far: 2, dest: 4 }), sites, dist);
    expect(moves).toEqual([expect.objectContaining({ from: 'far', to: 'dest', vials: 40 })]);
  });

  it('makes one trip per pair of sites', () => {
    const moves = suggestTransfers({ a: 200, b: 0, c: 0, d: 0 }, targetVials({ a: 2, b: 6, c: 6, d: 6 }), [
      { id: 'a', eligible: true }, { id: 'b', eligible: true }, { id: 'c', eligible: true }, { id: 'd', eligible: true },
    ], between);
    const pairs = moves.map((m) => `${m.from}>${m.to}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('never takes a referral hospital below its reserve, even when the plan would', () => {
    const sites: TransferSite[] = [{ id: 'ref', eligible: true, keep: 30 }, { id: 'town', eligible: true }];
    const moves = suggestTransfers({ ref: 50, town: 0 }, targetVials({ town: 5 }), sites, () => 20);
    expect(moves).toEqual([expect.objectContaining({ from: 'ref', to: 'town', vials: 20 })]);
  });

  it('gives a site with no antivenom its first course before topping up one that has some', () => {
    const sites: TransferSite[] = [{ id: 'store', eligible: true }, { id: 'a', eligible: true }, { id: 'b', eligible: true }];
    const after = apply({ store: 20, a: 10, b: 0 }, suggestTransfers({ store: 20, a: 10, b: 0 }, targetVials({ a: 3, b: 1 }), sites, () => 30));
    expect(after.b).toBe(10);
    expect(after.a).toBe(20);
  });

  it('suggests nothing when stock already matches the plan', () => {
    expect(suggestTransfers(target, target, SITES, between)).toEqual([]);
  });
});

describe('buildAlerts', () => {
  const fac = (id: string): Facility => ({
    id, name: id, nameUr: id, kind: 'thq', sector: 'public', district: 'D', tehsil: 'T', lat: 0, lng: 0, phone: '', doctor: '24h', rabiesCentre: false, checked: 'map',
  });
  const st = (over: Partial<FacilityState> = {}): FacilityState => ({
    stock: { asv: 20, arv: 10, rig: 0 }, expiry: { asv: '2027-09-01', arv: '2027-09-01', rig: null },
    fridgeOk: true, doctorPresent: true, updatedAt: NOW - HOUR, verifiedAt: null, reportedOut: {}, reports: {}, trust: { ok: 0, bad: 0 }, recheck: false, incoming: [], ...over,
  });
  const kinds = (s: FacilityState) => buildAlerts([fac('a')], { a: s }, NOW).map((a) => a.kind);

  it('is quiet for a healthy facility', () => {
    expect(kinds(st())).toEqual([]);
  });
  it('flags a failed fridge that still holds stock', () => {
    expect(kinds(st({ fridgeOk: false }))).toContain('fridge');
  });
  it('flags counts not updated for more than two days', () => {
    expect(kinds(st({ updatedAt: NOW - 60 * HOUR }))).toContain('stale');
  });
  it('flags stock expiring within 60 days', () => {
    expect(kinds(st({ expiry: { asv: '2027-01-10', arv: '2027-09-01', rig: null } }))).toContain('expiry');
  });
  it('flags a patient-reported stock-out', () => {
    expect(kinds(st({ reportedOut: { arv: NOW - 2 * HOUR }, updatedAt: NOW - 5 * HOUR }))).toContain('reported_out');
  });
  it('flags antivenom that does not make up whole courses', () => {
    expect(kinds(st({ stock: { asv: 8, arv: 10, rig: 0 } }))).toContain('stray_vials');
  });
});
