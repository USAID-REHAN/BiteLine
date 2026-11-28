import loadHighs from 'highs';
import { describe, expect, it } from 'vitest';
import { FACILITIES, FACILITY_BY_ID, TEHSILS, ZONES } from '../data/places';
import { regionCourses } from './demand';
import { evaluatePlacement, REFERRAL_RESERVE_COURSES, solvePlan } from './optimizer';
import {
  buildPlanInput, compareStrategies, coursesAfterMoves, currentCourses, evaluateCurrent, strandedVials, tehsilsWithoutStore, totalAntivenom, transfersForPlan, vaccineHubRows,
  vialsAfterMoves,
} from './region';
import { seedWorld, setFridge } from './world';

const NOW = Date.UTC(2026, 10, 28, 9, 0, 0);
const world = seedWorld(NOW);
const input = buildPlanInput(world.states, { monsoon: false, equityFloor: true });
const node = () => loadHighs();

describe('the pilot region as seeded', () => {
  it('covers 13 tehsils, each with a public hospital that has a doctor day and night', () => {
    expect(TEHSILS).toHaveLength(13);
    for (const tehsil of TEHSILS) {
      expect(FACILITIES.some((f) => f.tehsil === tehsil && f.sector === 'public' && f.doctor === '24h')).toBe(true);
    }
  });

  it('cannot store antivenom in Hassan Abdal while its only fridge is down', () => {
    expect(tehsilsWithoutStore(input)).toEqual(['Hassan Abdal']);
    const repaired = buildPlanInput(setFridge(world, 'thq_hassan', true, NOW).states, { monsoon: false, equityFloor: true });
    expect(tehsilsWithoutStore(repaired)).toEqual([]);
  });

  it('needs roughly 2,100 antivenom vials a year against 498 on the shelf', () => {
    const neededVials = regionCourses(ZONES) * 10;
    expect(neededVials).toBeGreaterThan(1900);
    expect(neededVials).toBeLessThan(2300);
    expect(totalAntivenom(world.states)).toBe(498);
  });

  it('has antivenom stranded where it cannot treat anyone', () => {
    // 8 at Murree (short of a course), 7 at a day clinic, 3 behind a failed fridge
    expect(strandedVials(world.states, input)).toBe(18);
  });
});

describe('the plan for the pilot region', () => {
  it('solves exactly, in well under a second, and leaves no tehsil empty', async () => {
    const plan = await solvePlan(input, node);
    expect(plan.solver).toBe('highs');
    expect(plan.ms).toBeLessThan(1000);
    const without = tehsilsWithoutStore(input);
    for (const tehsil of TEHSILS) {
      const inTehsil = FACILITIES.filter((f) => f.tehsil === tehsil).reduce((sum, f) => sum + (plan.courses[f.id] ?? 0), 0);
      if (without.includes(tehsil)) expect(inTehsil).toBe(0);
      else expect(inTehsil).toBeGreaterThanOrEqual(1);
    }
    expect(Object.values(plan.courses).reduce((a, b) => a + b, 0)).toBe(49);
  });

  it('spreads the city share across city hospitals instead of piling it into one', async () => {
    const plan = await solvePlan(input, node);
    const city = ['hfh', 'bbh', 'dhq_rwp', 'cgh'].filter((id) => plan.courses[id] > 0);
    expect(city.length).toBeGreaterThanOrEqual(2);
  });

  it('reaches more patients within the hour than today’s placement', async () => {
    const plan = await solvePlan(input, node);
    const today = evaluateCurrent(world.states, input);
    const planned = evaluatePlacement(input, coursesAfterMoves(world.states, input, transfersForPlan(world.states, input, plan.courses)));
    expect(planned.within60).toBeGreaterThan(today.within60);
    expect(planned.value).toBeGreaterThan(today.value);
  });

  it('turns into transfers that conserve stock and empty the sites that cannot give it', async () => {
    const plan = await solvePlan(input, node);
    const moves = transfersForPlan(world.states, input, plan.courses);
    const after = vialsAfterMoves(world.states, moves);
    expect(Object.values(after).reduce((a, b) => a + b, 0)).toBe(498);
    expect(after.rhc_mandra).toBe(0);
    expect(after.thq_hassan).toBe(0);
    for (const m of moves) expect(FACILITY_BY_ID[m.to].doctor).toBe('24h');
  });

  it('moves whole courses between working hospitals, one trip per pair, and keeps referral reserves', async () => {
    const plan = await solvePlan(input, node);
    const moves = transfersForPlan(world.states, input, plan.courses);
    const after = vialsAfterMoves(world.states, moves);
    for (const m of moves.filter((x) => x.reason === 'rebalance')) {
      expect(m.vials % 10).toBe(0);
      expect(m.vials).toBeGreaterThanOrEqual(10);
    }
    const pairs = moves.map((m) => m.from + '>' + m.to);
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const f of FACILITIES.filter((x) => x.kind === 'teaching' || x.kind === 'dhq')) {
      expect(after[f.id]).toBeGreaterThanOrEqual(Math.min(world.states[f.id].stock.asv, REFERRAL_RESERVE_COURSES * 10));
    }
    expect(after.hfh).toBeGreaterThanOrEqual(30);
  });

  it('lands within a course of the solver at every site, and leaves no planned site empty', async () => {
    const plan = await solvePlan(input, node);
    const after = coursesAfterMoves(world.states, input, transfersForPlan(world.states, input, plan.courses));
    for (const [id, c] of Object.entries(plan.courses)) {
      expect(Math.abs((after[id] ?? 0) - c)).toBeLessThanOrEqual(1);
      if (c > 0) expect(after[id]).toBeGreaterThan(0);
    }
    expect(after.thq_kotli).toBeGreaterThan(0);
  });

  it('shifts stock toward farm tehsils in monsoon mode', async () => {
    const dry = await solvePlan(input, node);
    const wet = await solvePlan(buildPlanInput(world.states, { monsoon: true, equityFloor: true }), node);
    const cityIds = ['hfh', 'bbh', 'dhq_rwp', 'cgh'];
    const city = (c: Record<string, number>) => cityIds.reduce((sum, id) => sum + (c[id] ?? 0), 0);
    expect(city(wet.courses)).toBeLessThanOrEqual(city(dry.courses));
  });
});

describe('the simulation for the pilot region', () => {
  it('shows fewer wasted trips and faster treatment with BiteLine than without', async () => {
    const plan = await solvePlan(input, node);
    const sim = compareStrategies(input, currentCourses(world.states, input), plan.courses, 120, 1);
    expect(sim.today.wastedTrips).toBeGreaterThan(sim.routingOnly.wastedTrips);
    expect(sim.routingOnly.wastedTrips).toBe(0);
    expect(sim.routingAndPlan.within60).toBeGreaterThan(sim.today.within60);
  });

  it('is faster for the same patients, even where the median over everyone treated rises', async () => {
    const plan = await solvePlan(input, node);
    const sim = compareStrategies(input, currentCourses(world.states, input), plan.courses, 120, 1);
    expect(sim.sameMedian.share).toBeGreaterThan(0);
    expect(sim.sameMedian.routingOnly!).toBeLessThan(sim.sameMedian.today!);
    expect(sim.sameMedian.routingAndPlan!).toBeLessThan(sim.sameMedian.today!);
  });

  it('uses fewer vaccine vials per patient as vaccination moves to fewer, busier centres', () => {
    const rows = vaccineHubRows([22, 16, 6]);
    expect(rows[0].vialsPerPatient).toBeGreaterThan(rows[2].vialsPerPatient);
    expect(rows[0].avgTravelMin).toBeLessThan(rows[2].avgTravelMin);
  });
});
