import { describe, expect, it } from 'vitest';
import { availableUnits, confidence, needFor, onDuty, rankFacilities, type RankInput } from './ranking';
import type { Facility, FacilityState, Hold, Med } from './types';

const NOW = Date.UTC(2026, 10, 28, 9, 0, 0);
const HOUR = 3_600_000;

const fac = (id: string, over: Partial<Facility> = {}): Facility => ({
  id, name: id, nameUr: id, kind: 'thq', sector: 'public', district: 'D', tehsil: 'T',
  lat: 0, lng: 0, phone: '', doctor: '24h', rabiesCentre: false, ...over,
});

const state = (stock: Partial<Record<Med, number>>, over: Partial<FacilityState> = {}): FacilityState => ({
  stock: { asv: 0, arv: 0, rig: 0, ...stock },
  expiry: { asv: null, arv: null, rig: null },
  fridgeOk: true, doctorPresent: true, updatedAt: NOW - HOUR, verifiedAt: null, reportedOut: {}, ...over,
});

function rank(
  rows: { f: Facility; s: FacilityState; min: number }[],
  over: Partial<RankInput> = {},
) {
  return rankFacilities({
    bite: 'snake', patients: 1, category: null,
    facilities: rows.map((r) => r.f),
    states: Object.fromEntries(rows.map((r) => [r.f.id, r.s])),
    holds: [], now: NOW, hour: 12,
    travelMin: Object.fromEntries(rows.map((r) => [r.f.id, r.min])),
    betweenMin: () => 30,
    ...over,
  });
}

describe('needFor', () => {
  it('asks for one full antivenom course per snakebite patient', () => {
    expect(needFor('snake', 1, null)).toEqual({ asv: 10 });
    expect(needFor('snake', 3, null)).toEqual({ asv: 30 });
  });
  it('asks for vaccine only for a category 2 dog bite', () => {
    expect(needFor('dog', 1, 2)).toEqual({ arv: 1 });
  });
  it('adds one antibody vial per patient for category 3, and shares vaccine vials four to one', () => {
    expect(needFor('dog', 5, 3)).toEqual({ arv: 2, rig: 5 });
  });
});

describe('onDuty', () => {
  it('treats a day facility as closed at 2 am and open at noon', () => {
    const f = fac('a', { doctor: 'day' });
    expect(onDuty(f, state({}), 2)).toBe(false);
    expect(onDuty(f, state({}), 12)).toBe(true);
  });
  it('respects staff switching the doctor off at a 24-hour facility', () => {
    expect(onDuty(fac('a'), state({}, { doctorPresent: false }), 12)).toBe(false);
  });
});

describe('availableUnits', () => {
  const hold = (expiresAt: number): Hold => ({ id: 'h', caseId: 'c', facilityId: 'a', med: 'asv', units: 10, expiresAt });
  it('subtracts stock held for a patient on the way', () => {
    expect(availableUnits('a', 'asv', state({ asv: 30 }), [hold(NOW + HOUR)], NOW)).toBe(20);
  });
  it('ignores a hold that has run out', () => {
    expect(availableUnits('a', 'asv', state({ asv: 30 }), [hold(NOW - 1)], NOW)).toBe(30);
  });
});

describe('confidence', () => {
  it('falls as the last update gets older', () => {
    expect(confidence(30, 10, 1, false)).toBeGreaterThan(confidence(30, 10, 30, false));
    expect(confidence(30, 10, 30, false)).toBeGreaterThan(confidence(30, 10, 60, false));
  });
  it('is lower when the shelf holds only just enough', () => {
    expect(confidence(10, 10, 1, false)).toBeLessThan(confidence(30, 10, 1, false));
  });
  it('collapses when a patient reported the medicine missing', () => {
    expect(confidence(30, 10, 1, true)).toBeLessThanOrEqual(0.1);
  });
});

describe('rankFacilities', () => {
  it('skips the nearest facility when it is out of stock and says why', () => {
    const r = rank([
      { f: fac('near'), s: state({ asv: 0 }), min: 5 },
      { f: fac('far'), s: state({ asv: 30 }), min: 20 },
    ]);
    expect(r.options[0].facility.id).toBe('far');
    expect(r.blocked).toContainEqual(expect.objectContaining({ why: 'no_stock', facility: expect.objectContaining({ id: 'near' }) }));
  });

  it('offers only facilities with a doctor on duty at 2 am', () => {
    const rows = [
      { f: fac('dayclinic', { doctor: 'day' }), s: state({ asv: 30 }), min: 5 },
      { f: fac('hospital'), s: state({ asv: 30 }), min: 25 },
    ];
    const night = rank(rows, { hour: 2 });
    expect(night.options.map((o) => o.facility.id)).toEqual(['hospital']);
    expect(night.blocked[0]).toMatchObject({ why: 'no_doctor_now' });
    expect(rank(rows, { hour: 12 }).options[0].facility.id).toBe('dayclinic');
  });

  it('ranks a closer facility with a three-day-old count below a slightly farther fresh one', () => {
    const r = rank([
      { f: fac('stale'), s: state({ asv: 30 }, { updatedAt: NOW - 60 * HOUR }), min: 10 },
      { f: fac('fresh'), s: state({ asv: 30 }, { updatedAt: NOW - HOUR }), min: 16 },
    ]);
    expect(r.options.map((o) => o.facility.id)).toEqual(['fresh', 'stale']);
    expect(r.options[1].stale).toBe(true);
    expect(r.options[1].expectedMin).toBeGreaterThan(r.options[1].travelMin);
  });

  it('trusts a count again once a patient confirms being treated there', () => {
    const r = rank([
      { f: fac('confirmed'), s: state({ asv: 30 }, { updatedAt: NOW - 60 * HOUR, verifiedAt: NOW - HOUR }), min: 10 },
      { f: fac('fresh'), s: state({ asv: 30 }), min: 16 },
    ]);
    expect(r.options[0].facility.id).toBe('confirmed');
    expect(r.options[0].stale).toBe(false);
  });

  it('sends five category 3 dog-bite patients to a place with enough for all of them', () => {
    const r = rank(
      [
        { f: fac('a'), s: state({ arv: 10, rig: 3 }), min: 5 },
        { f: fac('b'), s: state({ arv: 10, rig: 2 }), min: 12 },
        { f: fac('c'), s: state({ arv: 10, rig: 6 }), min: 30 },
      ],
      { bite: 'dog', patients: 5, category: 3 },
    );
    expect(r.options.map((o) => o.facility.id)).toEqual(['c']);
    expect(r.split).toBeNull();
    expect(r.blocked.map((b) => b.why)).toEqual(['not_enough', 'not_enough']);
  });

  it('splits the group across facilities when no single one has enough', () => {
    const r = rank(
      [
        { f: fac('a'), s: state({ arv: 10, rig: 3 }), min: 5 },
        { f: fac('b'), s: state({ arv: 10, rig: 2 }), min: 12 },
      ],
      { bite: 'dog', patients: 5, category: 3 },
    );
    expect(r.options).toEqual([]);
    expect(r.split?.map((p) => [p.facility.id, p.patients])).toEqual([['a', 3], ['b', 2]]);
  });

  it('blocks a facility whose fridge has failed', () => {
    const r = rank([{ f: fac('warm'), s: state({ asv: 30 }, { fridgeOk: false }), min: 5 }]);
    expect(r.options).toEqual([]);
    expect(r.blocked[0]).toMatchObject({ why: 'fridge' });
  });

  it('blocks a facility a patient just reported empty, until staff update the count', () => {
    const reported = state({ asv: 30 }, { updatedAt: NOW - 5 * HOUR, reportedOut: { asv: NOW - HOUR } });
    expect(rank([{ f: fac('a'), s: reported, min: 5 }]).blocked[0]).toMatchObject({ why: 'reported_out' });

    const corrected = state({ asv: 30 }, { updatedAt: NOW - 0.5 * HOUR, reportedOut: { asv: NOW - HOUR } });
    expect(rank([{ f: fac('a'), s: corrected, min: 5 }]).options).toHaveLength(1);
  });

  it('does not offer the last course when it is already held for someone else', () => {
    const hold: Hold = { id: 'h', caseId: 'c', facilityId: 'a', med: 'asv', units: 10, expiresAt: NOW + HOUR };
    const r = rank([{ f: fac('a'), s: state({ asv: 10 }), min: 5 }], { holds: [hold] });
    expect(r.options).toEqual([]);
    expect(r.blocked[0]).toMatchObject({ why: 'no_stock' });
  });

  it('still names the nearest 24-hour hospital when nothing has confirmed stock', () => {
    const r = rank([
      { f: fac('clinic', { doctor: 'day' }), s: state({}), min: 4 },
      { f: fac('hospital'), s: state({}), min: 22 },
      { f: fac('farther'), s: state({}), min: 60 },
    ]);
    expect(r.options).toEqual([]);
    expect(r.fallback?.facility.id).toBe('hospital');
  });

  it('drops facilities beyond four hours of travel', () => {
    const r = rank([{ f: fac('remote'), s: state({ asv: 30 }), min: 300 }]);
    expect(r.options).toEqual([]);
  });
});
