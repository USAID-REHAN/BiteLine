import loadHighs from 'highs';
import { describe, expect, it } from 'vitest';
import { FACILITIES, FACILITY_BY_ID, TEHSILS, ZONES } from '../data/places';
import { regionCourses } from './demand';
import { solvePlan } from './optimizer';
import { buildPlanInput, compareStrategies, currentCourses, evaluateCurrent, strandedVials, tehsilsWithoutStore, totalAntivenom, transfersForPlan, vaccineHubRows } from './region';
import { applyTransfers, seedWorld, setFridge } from './world';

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
    const planned = evaluateCurrent(applyTransfers(world, transfersForPlan(world.states, input, plan.courses), NOW).states, input);
    expect(planned.within60).toBeGreaterThan(today.within60);
    expect(planned.value).toBeGreaterThan(today.value);
  });

  it('turns into transfers that conserve stock and empty the sites that cannot give it', async () => {
    const plan = await solvePlan(input, node);
    const moves = transfersForPlan(world.states, input, plan.courses);
    const after = applyTransfers(world, moves, NOW);
    expect(totalAntivenom(after.states)).toBe(498);
    expect(after.states.rhc_mandra.stock.asv).toBe(0);
    expect(after.states.thq_hassan.stock.asv).toBe(0);
    for (const m of moves) expect(FACILITY_BY_ID[m.to].doctor).toBe('24h');
    expect(currentCourses(after.states, input)).toEqual(Object.fromEntries(Object.entries(plan.courses)));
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

  it('uses fewer vaccine vials per patient as vaccination moves to fewer, busier centres', () => {
    const rows = vaccineHubRows([22, 16, 6]);
    expect(rows[0].vialsPerPatient).toBeGreaterThan(rows[2].vialsPerPatient);
    expect(rows[0].avgTravelMin).toBeLessThan(rows[2].avgTravelMin);
  });
});
