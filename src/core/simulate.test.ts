import { describe, expect, it } from 'vitest';
import { sharedMedians, simulateAntivenom, simulateWithTimes, vialsPerPatient, type SimInput } from './simulate';

const MIN: Record<string, Record<string, number>> = {
  village: { clinic: 8, hospital: 55 },
  town: { clinic: 40, hospital: 6 },
};
const BETWEEN: Record<string, number> = { 'clinic|hospital': 60, 'hospital|clinic': 60 };

const input = (over: Partial<SimInput> = {}): SimInput => ({
  zones: [
    { id: 'village', demand: 6 },
    { id: 'town', demand: 2 },
  ],
  placement: { hospital: 5 },
  allFacilityIds: ['clinic', 'hospital'],
  minutes: (zone, fac) => MIN[zone][fac],
  between: (a, b) => (a === b ? 0 : BETWEEN[`${a}|${b}`]),
  runs: 400,
  seed: 7,
  ...over,
});

describe('simulateAntivenom', () => {
  it('gives the same answer for the same seed', () => {
    expect(simulateAntivenom(input(), 'informed')).toEqual(simulateAntivenom(input(), 'informed'));
  });

  it('never treats more patients than there are courses', () => {
    const r = simulateAntivenom(input(), 'informed');
    const treatedPerRun = (r.within60 + r.within120 + r.later) * r.patients;
    expect(treatedPerRun).toBeLessThanOrEqual(5 + 1e-9);
    expect(r.within60 + r.within120 + r.later + r.untreated).toBeCloseTo(1, 6);
  });

  it('wastes no trips when families know where the stock is', () => {
    expect(simulateAntivenom(input(), 'informed').wastedTrips).toBe(0);
  });

  it('wastes trips and time when families try the nearest facility first', () => {
    const blind = simulateAntivenom(input(), 'door_to_door');
    const informed = simulateAntivenom(input(), 'informed');
    expect(blind.wastedTrips).toBeGreaterThan(0.4);
    expect(blind.within60).toBeLessThan(informed.within60);
  });

  it('reaches more patients within the hour when stock sits near the demand', () => {
    // Here the village is 75 minutes from the hospital, so city-only stock misses the first hour.
    const minutes = (zone: string, fac: string) => (zone === 'village' && fac === 'hospital' ? 75 : MIN[zone][fac]);
    const central = simulateAntivenom(input({ minutes, placement: { hospital: 5 } }), 'informed');
    const spread = simulateAntivenom(input({ minutes, placement: { hospital: 1, clinic: 4 } }), 'informed');
    expect(spread.within60).toBeGreaterThan(central.within60);
  });

  it('reports nothing treated when there is no stock', () => {
    const r = simulateAntivenom(input({ placement: {} }), 'informed');
    expect(r.untreated).toBeCloseTo(1, 6);
    expect(r.medianMin).toBeNull();
  });
});

describe('simulateWithTimes', () => {
  it('draws the same patients whatever the routing or the placement', () => {
    const blind = simulateWithTimes(input(), 'door_to_door');
    const informed = simulateWithTimes(input({ placement: { clinic: 2, hospital: 3 } }), 'informed');
    expect(blind.times.length).toBe(informed.times.length);
    expect(blind.times.length).toBeCloseTo(blind.outcome.patients * 400, 6);
    expect(blind.outcome).toEqual(simulateAntivenom(input(), 'door_to_door'));
  });
});

describe('sharedMedians', () => {
  it('times each scenario only on the patients every scenario treated', () => {
    const r = sharedMedians([
      [10, null, 30, 40],
      [5, 20, null, 50],
    ]);
    expect(r.medians).toEqual([40, 50]);
    expect(r.share).toBe(0.5);
  });
  it('gives no median when no patient was treated everywhere', () => {
    expect(sharedMedians([[null], [5]]).medians).toEqual([null, null]);
    expect(sharedMedians([]).medians).toEqual([]);
  });
});

describe('vialsPerPatient', () => {
  it('uses close to three vials per patient at a quiet clinic, where each visit opens its own vial', () => {
    expect(vialsPerPatient(0.3)).toBeGreaterThan(2.5);
    expect(vialsPerPatient(0.3)).toBeLessThanOrEqual(3);
  });
  it('uses under one vial per patient at a busy centre, where vials are shared', () => {
    expect(vialsPerPatient(30)).toBeLessThan(0.9);
    expect(vialsPerPatient(30)).toBeGreaterThan(0.74);
  });
  it('falls steadily as a centre gets busier', () => {
    expect(vialsPerPatient(1)).toBeGreaterThan(vialsPerPatient(5));
    expect(vialsPerPatient(5)).toBeGreaterThan(vialsPerPatient(20));
  });
});
