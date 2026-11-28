import loadHighs from 'highs';
import { describe, expect, it } from 'vitest';
import { buildLP, evaluatePlacement, greedyPlan, reserves, solvePlan, timeWeight, type PlanInput } from './optimizer';

const MINUTES: Record<string, Record<string, number>> = {
  z1: { s1: 10, s2: 70, s3: 150, s4: 200, s5: 12 },
  z2: { s1: 70, s2: 20, s3: 130, s4: 200, s5: 75 },
  z3: { s1: 150, s2: 130, s3: 15, s4: 100, s5: 150 },
  z4: { s1: 200, s2: 200, s3: 100, s4: 30, s5: 200 },
};

/** Four zones, five sites, 45 vials (four whole courses and five stray vials). */
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  zones: [
    { id: 'z1', demand: 6 },
    { id: 'z2', demand: 3 },
    { id: 'z3', demand: 0.5 },
    { id: 'z4', demand: 1 },
  ],
  sites: [
    { id: 's1', tehsil: 'T1', eligible: true },
    { id: 's2', tehsil: 'T2', eligible: true },
    { id: 's3', tehsil: 'T3', eligible: true },
    { id: 's4', tehsil: 'T4', eligible: false, excluded: 'no_24h_doctor' },
    { id: 's5', tehsil: 'T1', eligible: false, excluded: 'fridge' },
  ],
  minutes: (zone, site) => MINUTES[zone][site],
  totalVials: 45,
  equityFloor: true,
  ...over,
});

const node = () => loadHighs();
const total = (courses: Record<string, number>) => Object.values(courses).reduce((a, b) => a + b, 0);

describe('referral reserve', () => {
  // s3 serves only a tiny zone, so without a reserve it would get the floor's single course at most.
  const withReserve = () =>
    input({
      totalVials: 100,
      sites: [
        { id: 's1', tehsil: 'T1', eligible: true },
        { id: 's2', tehsil: 'T2', eligible: true },
        { id: 's3', tehsil: 'T3', eligible: true, minCourses: 3 },
        { id: 's4', tehsil: 'T4', eligible: false, excluded: 'no_24h_doctor' },
        { id: 's5', tehsil: 'T1', eligible: false, excluded: 'fridge' },
      ],
    });

  it('keeps at least the reserve at the referral site, exactly and in the backup planner', async () => {
    expect((await solvePlan(withReserve(), node)).courses.s3).toBeGreaterThanOrEqual(3);
    expect(greedyPlan(withReserve()).courses.s3).toBeGreaterThanOrEqual(3);
    expect(buildLP(withReserve()).lp).toContain('3 <= x2');
  });

  it('drops the reserve rather than make an impossible plan when stock is very short', () => {
    expect(reserves(withReserve())).toEqual({ s3: 3 });
    expect(reserves({ ...withReserve(), totalVials: 40 })).toEqual({});
  });
});

describe('timeWeight', () => {
  it('gives full credit up to an hour', () => {
    expect(timeWeight(0)).toBe(1);
    expect(timeWeight(60)).toBe(1);
  });
  it('falls to a fifth at four hours and to nothing beyond', () => {
    expect(timeWeight(240)).toBeCloseTo(0.2, 6);
    expect(timeWeight(150)).toBeCloseTo(0.6, 6);
    expect(timeWeight(241)).toBe(0);
  });
});

describe('evaluatePlacement', () => {
  it('counts patients reached within the hour from the nearest stocked site', () => {
    const e = evaluatePlacement(input(), { s1: 4 });
    expect(e.within60).toBeCloseTo(4, 6);
    expect(e.unreached).toBeCloseTo(6.5, 6);
    expect(e.served.s1.patients).toBeCloseTo(4, 6);
  });
});

describe('buildLP', () => {
  it('declares one whole-number variable per eligible site and none for excluded sites', () => {
    const { lp, siteVar } = buildLP(input());
    expect(Object.keys(siteVar).sort()).toEqual(['s1', 's2', 's3']);
    expect(lp).toMatch(/^Maximize/);
    expect(lp).toContain('General');
  });
});

describe.each([
  ['HiGHS', (i: PlanInput) => solvePlan(i, node)],
  ['greedy', async (i: PlanInput) => greedyPlan(i)],
])('%s plan', (_name, plan) => {
  it('never allocates more whole courses than the vials allow', async () => {
    const r = await plan(input());
    expect(total(r.courses)).toBeLessThanOrEqual(4);
    expect(r.unusedVials).toBe(45 - total(r.courses) * 10);
  });

  it('puts nothing where there is no 24-hour doctor or the fridge has failed', async () => {
    const r = await plan(input());
    expect(r.courses.s4 ?? 0).toBe(0);
    expect(r.courses.s5 ?? 0).toBe(0);
    expect(r.excluded).toEqual({ s4: 'no_24h_doctor', s5: 'fridge' });
  });

  it('gives every tehsil that has an eligible site at least one course', async () => {
    const r = await plan(input());
    expect(r.courses.s1).toBeGreaterThanOrEqual(1);
    expect(r.courses.s2).toBeGreaterThanOrEqual(1);
    expect(r.courses.s3).toBeGreaterThanOrEqual(1);
    expect(r.floorApplied).toBe(true);
  });

  it('skips the equity floor when there are fewer courses than tehsils', async () => {
    const r = await plan(input({ totalVials: 20 }));
    expect(total(r.courses)).toBe(2);
    expect(r.floorApplied).toBe(false);
  });

  it('allocates nothing when there is less than one course', async () => {
    const r = await plan(input({ totalVials: 9 }));
    expect(total(r.courses)).toBe(0);
    expect(r.unusedVials).toBe(9);
  });
});

describe('fair-share cap', () => {
  it('lets no zone claim more than its share of scarce stock', () => {
    const e = evaluatePlacement(input({ fairShareSlack: 1 }), { s1: 4 });
    const z1 = e.served.s1.zones.find((z) => z.id === 'z1')!;
    expect(z1.patients).toBeCloseTo(6 * (4 / 10.5), 6);
    expect(e.within120).toBeGreaterThan(0); // the rest of the stock travels to farther zones
  });

  it('has no effect when there is enough for everyone', () => {
    const e = evaluatePlacement(input({ fairShareSlack: 1, totalVials: 200 }), { s1: 20 });
    expect(e.served.s1.zones.find((z) => z.id === 'z1')!.patients).toBeCloseTo(6, 6);
  });

  it('moves stock out to where the unserved demand is', async () => {
    const uncapped = await solvePlan(input({ equityFloor: false }), node);
    const capped = await solvePlan(input({ equityFloor: false, fairShareSlack: 1 }), node);
    expect(uncapped.courses).toMatchObject({ s1: 4, s2: 0, s3: 0 });
    expect(capped.courses).toMatchObject({ s1: 2, s2: 1, s3: 1 });
  });

  it('explains each site by the zones it would serve', async () => {
    const plan = await solvePlan(input({ equityFloor: false, fairShareSlack: 1 }), node);
    expect(plan.served.s3.zones.map((z) => z.id)).toContain('z3');
    expect(plan.served.s1.avgMin).toBeCloseTo(10, 6);
  });
});

describe('solvePlan', () => {
  it('uses the exact solver and reports it', async () => {
    const r = await solvePlan(input(), node);
    expect(r.solver).toBe('highs');
    expect(r.ms).toBeGreaterThanOrEqual(0);
  });

  it('is at least as good as the greedy plan', async () => {
    const exact = await solvePlan(input(), node);
    expect(exact.value).toBeGreaterThanOrEqual(greedyPlan(input()).value - 1e-6);
  });

  it('shows what fairness costs: dropping the floor never lowers the total', async () => {
    const fair = await solvePlan(input({ equityFloor: true }), node);
    const free = await solvePlan(input({ equityFloor: false }), node);
    expect(free.value).toBeGreaterThanOrEqual(fair.value - 1e-6);
    expect(free.value).toBeCloseTo(4, 4);
    expect(fair.value).toBeLessThan(4);
  });

  it('falls back to the greedy plan when the solver cannot load', async () => {
    const r = await solvePlan(input(), () => Promise.reject(new Error('WebAssembly blocked')));
    expect(r.solver).toBe('greedy');
    expect(total(r.courses)).toBe(4);
  });
});
