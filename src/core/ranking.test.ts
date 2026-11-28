import { describe, expect, it } from 'vitest';
import { availableUnits, cannotTreatNow, confidence, needFor, onDuty, rankFacilities, type RankInput } from './ranking';
import type { Facility, FacilityState, Hold, Med } from './types';

const NOW = Date.UTC(2026, 10, 28, 9, 0, 0);
const HOUR = 3_600_000;

const fac = (id: string, over: Partial<Facility> = {}): Facility => ({
  id, name: id, nameUr: id, kind: 'thq', sector: 'public', district: 'D', tehsil: 'T',
  lat: 0, lng: 0, phone: '', doctor: '24h', rabiesCentre: false, checked: 'map', ...over,
});

const state = (stock: Partial<Record<Med, number>>, over: Partial<FacilityState> = {}): FacilityState => ({
  stock: { asv: 0, arv: 0, rig: 0, ...stock },
  expiry: { asv: null, arv: null, rig: null },
  fridgeOk: true, doctorPresent: true, updatedAt: NOW - HOUR, verifiedAt: null, reportedOut: {}, reports: {}, trust: { ok: 0, bad: 0 }, recheck: false, incoming: [], ...over,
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

describe('cannotTreatNow (checked again for a family already on the way)', () => {
  it('says nothing when the fridge works and a doctor is on duty', () => {
    expect(cannotTreatNow(fac('a'), state({ arv: 5 }), 12)).toBeNull();
  });
  it('reports a failed fridge', () => {
    expect(cannotTreatNow(fac('a'), state({ arv: 5 }, { fridgeOk: false }), 12)).toBe('fridge');
  });
  it('reports a doctor who has left', () => {
    expect(cannotTreatNow(fac('a'), state({ arv: 5 }, { doctorPresent: false }), 12)).toBe('no_doctor_now');
  });
  it('reports a day clinic that has closed for the night', () => {
    expect(cannotTreatNow(fac('a', { doctor: 'day' }), state({ arv: 5 }), 2)).toBe('no_doctor_now');
  });
  it('names the fridge first when both have failed, as the ranking does', () => {
    expect(cannotTreatNow(fac('a'), state({ arv: 5 }, { fridgeOk: false, doctorPresent: false }), 12)).toBe('fridge');
  });
});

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
    expect(confidence(30, 10, 1)).toBeGreaterThan(confidence(30, 10, 30));
    expect(confidence(30, 10, 30)).toBeGreaterThan(confidence(30, 10, 60));
  });
  it('is lower when the shelf holds only just enough', () => {
    expect(confidence(10, 10, 30)).toBeLessThan(confidence(30, 10, 30));
  });
  it('is lower at a facility that uses the medicine quickly', () => {
    expect(confidence(30, 10, 30, { usePerDay: 2 })).toBeLessThan(confidence(30, 10, 30, { usePerDay: 0.05 }));
  });
  it('is cut, not zeroed, by a single patient report', () => {
    const one = confidence(30, 10, 1, { reports: 1 });
    expect(one).toBeLessThan(confidence(30, 10, 1) * 0.5);
    expect(one).toBeGreaterThan(0.2);
  });
  it('collapses when two patients reported the medicine missing', () => {
    expect(confidence(30, 10, 1, { reports: 2 })).toBeLessThanOrEqual(0.1);
  });
  it('rises for a facility patients have confirmed many times', () => {
    expect(confidence(30, 10, 60, { trust: { ok: 12, bad: 0 } })).toBeGreaterThan(confidence(30, 10, 60));
  });
});

describe('rankFacilities', () => {
  it('skips the nearest facility when it is out of stock and says why', () => {
    const r = rank([
      { f: fac('near'), s: state({ asv: 0 }), min: 5 },
      { f: fac('far'), s: state({ asv: 30 }), min: 20 },
    ]);
    expect(r.options[0].facility.id).toBe('far');
    expect(r.blocked).toContainEqual(expect.objectContaining({ why: 'no_stock', med: 'asv', facility: expect.objectContaining({ id: 'near' }) }));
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
    expect(r.options[1]).toMatchObject({ stale: true, callFirst: true });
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

  it('trusts an old count less at a facility that uses the medicine fast', () => {
    const rows = [
      { f: fac('busy'), s: state({ asv: 30 }, { updatedAt: NOW - 30 * HOUR }), min: 10 },
      { f: fac('quiet'), s: state({ asv: 30 }, { updatedAt: NOW - 30 * HOUR }), min: 10 },
    ];
    const r = rank(rows, { usePerDay: (id) => (id === 'busy' ? 20 : 0.5) });
    expect(r.options.map((o) => o.facility.id)).toEqual(['quiet', 'busy']);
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

  it('demotes a facility on one patient report and asks the family to call first', () => {
    const reported = state({ asv: 30 }, { updatedAt: NOW - 5 * HOUR, reportedOut: { asv: NOW - HOUR }, reports: { asv: 1 } });
    const r = rank([
      { f: fac('reported'), s: reported, min: 5 },
      { f: fac('clean'), s: state({ asv: 30 }), min: 14 },
    ]);
    expect(r.options.map((o) => o.facility.id)).toEqual(['clean', 'reported']);
    expect(r.options[1]).toMatchObject({ reported: true, callFirst: true });
    expect(r.options[1].reasons).toContain('one_report');
  });

  it('stops sending people after two reports, until staff update the count', () => {
    const twice = state({ asv: 30 }, { updatedAt: NOW - 5 * HOUR, reportedOut: { asv: NOW - HOUR }, reports: { asv: 2 } });
    expect(rank([{ f: fac('a'), s: twice, min: 5 }]).blocked[0]).toMatchObject({ why: 'reported_out', med: 'asv' });

    const answered = state({ asv: 30 }, { updatedAt: NOW - 0.5 * HOUR, reportedOut: { asv: NOW - HOUR }, reports: { asv: 2 } });
    const r = rank([{ f: fac('a'), s: answered, min: 5 }]);
    expect(r.options).toHaveLength(1);
    expect(r.options[0].reported).toBe(false);
  });

  it('forgets a patient report after a day', () => {
    const old = state({ asv: 30 }, { updatedAt: NOW - 40 * HOUR, reportedOut: { asv: NOW - 30 * HOUR }, reports: { asv: 2 } });
    expect(rank([{ f: fac('a'), s: old, min: 5 }]).options).toHaveLength(1);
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

describe('vaccine-only alternative for a category 3 dog bite', () => {
  const full = { f: fac('full'), s: state({ arv: 10, rig: 6 }), min: 59 };
  const dog = { bite: 'dog' as const, patients: 1, category: 3 as const };

  it('points out a much closer centre that has the vaccine but not the antibody shot', () => {
    const r = rank([{ f: fac('near'), s: state({ arv: 10, rig: 0 }), min: 9 }, full], dog);
    expect(r.options[0].facility.id).toBe('full');
    expect(r.vaccineOnly).toMatchObject({ facility: { id: 'near' }, travelMin: 9 });
  });

  it('says nothing when the saving is under half an hour', () => {
    const r = rank([{ f: fac('near'), s: state({ arv: 10, rig: 0 }), min: 40 }, full], dog);
    expect(r.vaccineOnly).toBeNull();
  });

  it('never suggests a centre with no doctor on duty or a failed fridge', () => {
    const closed = rank([{ f: fac('near', { doctor: 'day' }), s: state({ arv: 10, rig: 0 }), min: 9 }, full], { ...dog, hour: 2 });
    const warm = rank([{ f: fac('near'), s: state({ arv: 10, rig: 0 }, { fridgeOk: false }), min: 9 }, full], dog);
    expect(closed.vaccineOnly).toBeNull();
    expect(warm.vaccineOnly).toBeNull();
  });

  it('does not suggest a centre where a patient has just reported the vaccine missing', () => {
    const reported = state({ arv: 10, rig: 0 }, { updatedAt: NOW - 5 * HOUR, reportedOut: { arv: NOW - HOUR }, reports: { arv: 1 } });
    const r = rank([{ f: fac('near'), s: reported, min: 9 }, full], dog);
    expect(r.vaccineOnly).toBeNull();
  });

  it('does not apply to a category 2 bite, which needs the vaccine only', () => {
    const r = rank([{ f: fac('near'), s: state({ arv: 10, rig: 0 }), min: 9 }, full], { ...dog, category: 2 });
    expect(r.options[0].facility.id).toBe('near');
    expect(r.vaccineOnly).toBeNull();
  });
});

describe('stock not re-checked after a fridge failure', () => {
  it('asks the family to call first and trusts the count less, but does not hide the place', () => {
    const fresh = rank([{ f: fac('a'), s: state({ asv: 30 }), min: 20 }]).options[0];
    const after = rank([{ f: fac('a'), s: state({ asv: 30 }, { recheck: true }), min: 20 }]).options[0];
    expect(after.reasons).toContain('recheck');
    expect(after.reasons).not.toContain('fresh');
    expect(after.callFirst).toBe(true);
    expect(after.confidence).toBeLessThan(fresh.confidence);
  });
  it('ranks a re-checked hospital nearby above one with an unchecked fridge failure', () => {
    const r = rank([
      { f: fac('unchecked'), s: state({ asv: 30 }, { recheck: true }), min: 20 },
      { f: fac('checked'), s: state({ asv: 30 }), min: 24 },
    ]);
    expect(r.options[0].facility.id).toBe('checked');
  });
});
