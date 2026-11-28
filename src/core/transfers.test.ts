import { describe, expect, it } from 'vitest';
import { buildAlerts, suggestTransfers, targetVials, type TransferSite } from './transfers';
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
  it('turns courses into vials and parks stray vials at the largest store', () => {
    expect(targetVials({ hub: 3, town: 1 }, 48)).toEqual({ hub: 38, town: 10 });
  });
});

describe('suggestTransfers', () => {
  const current = { hub: 60, town: 0, hill: 0, clinic: 7, warm: 3 };
  const target = targetVials({ hub: 4, town: 2, hill: 1 }, 70);

  it('reaches the target exactly', () => {
    const moves = suggestTransfers(current, target, SITES, between);
    expect(apply(current, moves)).toEqual({ hub: 40, town: 20, hill: 10, clinic: 0, warm: 0 });
  });

  it('empties sites that cannot give the medicine safely, and says why', () => {
    const moves = suggestTransfers(current, target, SITES, between);
    expect(moves.filter((m) => m.from === 'clinic').every((m) => m.reason === 'no_doctor')).toBe(true);
    expect(moves.filter((m) => m.from === 'warm').every((m) => m.reason === 'fridge')).toBe(true);
    expect(moves.filter((m) => m.from === 'hub').every((m) => m.reason === 'rebalance')).toBe(true);
  });

  it('sends at-risk stock to the nearest site that needs it', () => {
    const moves = suggestTransfers(current, target, SITES, between);
    expect(moves.find((m) => m.from === 'warm')?.to).toBe('hill');
    expect(moves.find((m) => m.from === 'clinic')?.to).toBe('town');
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
    fridgeOk: true, doctorPresent: true, updatedAt: NOW - HOUR, verifiedAt: null, reportedOut: {}, reports: {}, trust: { ok: 0, bad: 0 }, ...over,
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
