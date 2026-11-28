import { ASV_VIALS_PER_COURSE, FULL_BENEFIT_MIN, MAX_TRAVEL_MIN, MIN_BENEFIT } from './constants';
import type { Facility, FacilityState } from './types';

/**
 * Where should scarce antivenom sit?
 *
 * Decide   x[site]       whole treatment courses stored at each site
 *          y[zone,site]  expected patients a year from a zone treated at a site
 * Maximise sum of timeWeight(minutes[zone,site]) * y[zone,site]
 * Subject to
 *          sum over sites of y[zone,site] <= fair share of demand[zone]   (see fairShareSlack)
 *          sum over zones of y[zone,site] <= x[site]
 *          sum of x <= floor(total vials / vials per course)
 *          x = 0 where there is no 24-hour doctor or no working fridge
 *          each tehsil with an eligible site gets at least one course (equity floor)
 *          a referral hospital keeps its reserve: x >= minCourses (see REFERRAL_RESERVE_COURSES)
 *
 * A mixed-integer programme, solved exactly by HiGHS. A greedy planner backs it up
 * if the solver cannot load.
 */

export type Exclusion = 'no_24h_doctor' | 'fridge' | 'private';

/**
 * Courses a referral hospital (teaching or district hospital) always keeps, whatever the plan:
 * the most severe snakebites are sent there, often from other hospitals, and may need more than one
 * course. Never more than the hospital holds today, so the reserve never pulls stock in.
 * A planning assumption, to be set with the district pharmacist before any pilot.
 */
export const REFERRAL_RESERVE_COURSES = 3;

export interface PlanZone {
  id: string;
  /** Expected patients a year needing antivenom. */
  demand: number;
}

export interface PlanSite {
  id: string;
  tehsil: string;
  eligible: boolean;
  excluded?: Exclusion;
  /** Courses the site keeps whatever the plan (a referral hospital's reserve). */
  minCourses?: number;
}

export interface PlanInput {
  zones: PlanZone[];
  sites: PlanSite[];
  minutes: (zoneId: string, siteId: string) => number;
  totalVials: number;
  equityFloor: boolean;
  /**
   * Fair-share rule. When stock covers only a fraction of need, no zone may be planned more than
   * that fraction of its own demand, times this slack. Without it the plan is arbitrary: any site
   * can "use up" its stock on the nearest patients and score the same. Leave undefined for no cap.
   */
  fairShareSlack?: number;
}

export interface PlanResult {
  solver: 'highs' | 'greedy';
  ms: number;
  /** Whole courses per eligible site. */
  courses: Record<string, number>;
  /** Time-weighted patients reached: the number being maximised. */
  value: number;
  unusedVials: number;
  excluded: Record<string, Exclusion>;
  /** False when the floor was requested but there are fewer courses than tehsils. */
  floorApplied: boolean;
  /** Which zones each site would serve under the plan: the "why" behind its share. */
  served: Record<string, Served>;
}

export interface Served {
  patients: number;
  avgMin: number;
  zones: { id: string; patients: number; min: number }[];
}

export interface Evaluation {
  value: number;
  totalDemand: number;
  within60: number;
  within120: number;
  later: number;
  unreached: number;
  served: Record<string, Served>;
}

/** The slice of the solver we use; lets tests and the browser supply their own loader. */
export interface LpSolver {
  solve(problem: string, options?: Record<string, unknown>): {
    Status: string;
    ObjectiveValue: number;
    /** Each column carries a Primal value when the solve succeeded. */
    Columns: Record<string, object>;
  };
}

const primal = (col: object | undefined): number => (col as { Primal?: number } | undefined)?.Primal ?? 0;

/** Value of treating a patient after this many minutes of travel: 1 within the hour, 0.2 at four hours, 0 beyond. */
export function timeWeight(min: number): number {
  if (min <= FULL_BENEFIT_MIN) return 1;
  if (min > MAX_TRAVEL_MIN) return 0;
  return 1 - ((min - FULL_BENEFIT_MIN) / (MAX_TRAVEL_MIN - FULL_BENEFIT_MIN)) * (1 - MIN_BENEFIT);
}

/** Whether antivenom may be stored at a facility, and if not, why. */
export function planSite(f: Facility, s: FacilityState): PlanSite {
  let excluded: Exclusion | undefined;
  if (f.sector !== 'public') excluded = 'private';
  else if (f.doctor !== '24h') excluded = 'no_24h_doctor';
  else if (!s.fridgeOk) excluded = 'fridge';
  const referral = f.kind === 'teaching' || f.kind === 'dhq';
  const minCourses = !excluded && referral ? Math.min(REFERRAL_RESERVE_COURSES, Math.floor(s.stock.asv / ASV_VIALS_PER_COURSE)) : 0;
  return { id: f.id, tehsil: f.tehsil, eligible: !excluded, excluded, ...(minCourses > 0 ? { minCourses } : {}) };
}

const totalCourses = (input: PlanInput) => Math.floor(input.totalVials / ASV_VIALS_PER_COURSE);
const eligibleSites = (input: PlanInput) => input.sites.filter((s) => s.eligible);
const floorTehsils = (input: PlanInput) => [...new Set(eligibleSites(input).map((s) => s.tehsil))];
const floorApplies = (input: PlanInput) => {
  const n = floorTehsils(input).length;
  return input.equityFloor && n > 0 && totalCourses(input) >= n;
};
/**
 * Each eligible site's reserve, when the reserves and the equity floor fit in the stock together.
 * If they do not (a very short supply), no reserve is applied rather than an impossible plan.
 */
export function reserves(input: PlanInput): Record<string, number> {
  const sites = eligibleSites(input).filter((s) => (s.minCourses ?? 0) > 0);
  const kept = sites.reduce((sum, s) => sum + s.minCourses!, 0);
  const covered = new Set(sites.map((s) => s.tehsil));
  const floorNeeds = floorApplies(input) ? floorTehsils(input).filter((t) => !covered.has(t)).length : 0;
  if (kept === 0 || kept + floorNeeds > totalCourses(input)) return {};
  return Object.fromEntries(sites.map((s) => [s.id, s.minCourses!]));
}

const exclusions = (input: PlanInput) =>
  Object.fromEntries(input.sites.filter((s) => !s.eligible && s.excluded).map((s) => [s.id, s.excluded!]));

/** The most each zone may be planned: all of its demand, or its fair share when stock is short. */
function demandCaps(input: PlanInput): Record<string, number> {
  const demand = input.zones.reduce((sum, z) => sum + z.demand, 0);
  const share = input.fairShareSlack == null || demand <= 0 ? 1 : Math.min(1, (input.fairShareSlack * totalCourses(input)) / demand);
  return Object.fromEntries(input.zones.map((z) => [z.id, z.demand * share]));
}

interface Pair {
  zone: string;
  site: string;
  min: number;
  w: number;
}

/** Every reachable (zone, eligible site) pair, nearest first. */
function reachablePairs(input: PlanInput): Pair[] {
  const pairs: Pair[] = [];
  for (const zone of input.zones) {
    if (zone.demand <= 0) continue;
    for (const site of eligibleSites(input)) {
      const min = input.minutes(zone.id, site.id);
      const w = timeWeight(min);
      if (w > 0) pairs.push({ zone: zone.id, site: site.id, min, w });
    }
  }
  return pairs.sort((a, b) => a.min - b.min);
}

function evaluateWithPairs(input: PlanInput, courses: Record<string, number>, pairs: Pair[]): Evaluation {
  const left = demandCaps(input);
  const cap: Record<string, number> = { ...courses };
  const served: Record<string, Served> = {};
  const sums: Record<string, number> = {};
  let value = 0;
  let within60 = 0;
  let within120 = 0;
  let later = 0;

  for (const p of pairs) {
    const c = cap[p.site] ?? 0;
    const d = left[p.zone];
    if (c <= 1e-9 || d <= 1e-9) continue;
    const take = Math.min(c, d);
    cap[p.site] = c - take;
    left[p.zone] = d - take;
    value += take * p.w;
    if (p.min <= 60) within60 += take;
    else if (p.min <= 120) within120 += take;
    else later += take;
    const s = (served[p.site] ??= { patients: 0, avgMin: 0, zones: [] });
    s.patients += take;
    s.zones.push({ id: p.zone, patients: take, min: p.min });
    sums[p.site] = (sums[p.site] ?? 0) + take * p.min;
  }
  for (const id of Object.keys(served)) served[id].avgMin = sums[id] / served[id].patients;

  const totalDemand = input.zones.reduce((sum, z) => sum + z.demand, 0);
  return { value, totalDemand, within60, within120, later, unreached: totalDemand - within60 - within120 - later, served };
}

/**
 * What a placement achieves if patients go to the nearest site that still has a course and no zone
 * takes more than its fair share. Used to compare today's stock with the plan on equal terms, and
 * to explain each site's share.
 */
export function evaluatePlacement(input: PlanInput, courses: Record<string, number>): Evaluation {
  return evaluateWithPairs(input, courses, reachablePairs(input));
}

/** Greedy planner: honour the equity floor, then add one course at a time wherever it helps most. */
export function greedyPlan(input: PlanInput): PlanResult {
  const started = performance.now();
  const sites = eligibleSites(input);
  const pairs = reachablePairs(input);
  const kept = reserves(input);
  const courses: Record<string, number> = Object.fromEntries(sites.map((s) => [s.id, kept[s.id] ?? 0]));
  const valueOf = (c: Record<string, number>) => evaluateWithPairs(input, c, pairs).value;
  let remaining = totalCourses(input) - Object.values(kept).reduce((a, b) => a + b, 0);
  const floorApplied = floorApplies(input);

  if (floorApplied) {
    for (const tehsil of floorTehsils(input)) {
      if (sites.some((s) => s.tehsil === tehsil && courses[s.id] > 0)) continue;
      let best = '';
      let bestValue = -1;
      for (const s of sites.filter((x) => x.tehsil === tehsil)) {
        const v = valueOf({ [s.id]: 1 });
        if (v > bestValue) {
          best = s.id;
          bestValue = v;
        }
      }
      courses[best] += 1;
      remaining -= 1;
    }
  }

  let current = valueOf(courses);
  while (remaining > 0 && sites.length > 0) {
    let best = sites[0].id;
    let bestValue = -1;
    for (const s of sites) {
      const v = valueOf({ ...courses, [s.id]: courses[s.id] + 1 });
      if (v > bestValue) {
        best = s.id;
        bestValue = v;
      }
    }
    if (bestValue <= current + 1e-9) break; // more stock would reach nobody new
    courses[best] += 1;
    current = bestValue;
    remaining -= 1;
  }

  const placed = Object.values(courses).reduce((a, b) => a + b, 0);
  return {
    solver: 'greedy',
    ms: performance.now() - started,
    courses,
    value: current,
    unusedVials: input.totalVials - placed * ASV_VIALS_PER_COURSE,
    excluded: exclusions(input),
    floorApplied,
    served: evaluateWithPairs(input, courses, pairs).served,
  };
}

/**
 * Among plans that reach the same patients equally well, prefer the one with less travel.
 * Small enough never to outweigh a real gain: four hours of travel costs 0.024 of one patient.
 */
const TIE_BREAK_PER_MIN = 1e-4;

const wrap = (terms: string[], perLine = 6) => {
  const lines: string[] = [];
  for (let i = 0; i < terms.length; i += perLine) lines.push(' ' + terms.slice(i, i + perLine).join(' + '));
  return lines.join(' +\n');
};

/** The model above written in CPLEX LP format, which HiGHS reads. */
export function buildLP(input: PlanInput): { lp: string; siteVar: Record<string, string>; pairs: (Pair & { name: string })[] } {
  const sites = eligibleSites(input);
  const zoneIdx: Record<string, number> = Object.fromEntries(input.zones.map((z, i) => [z.id, i]));
  const siteIdx: Record<string, number> = Object.fromEntries(sites.map((s, i) => [s.id, i]));
  const siteVar: Record<string, string> = Object.fromEntries(sites.map((s, i) => [s.id, `x${i}`]));
  const pairs = reachablePairs(input).map((p) => ({ ...p, name: `y${zoneIdx[p.zone]}_${siteIdx[p.site]}` }));
  const total = totalCourses(input);
  const caps = demandCaps(input);

  const out: string[] = ['Maximize', ' obj:', wrap(pairs.map((p) => `${(p.w - TIE_BREAK_PER_MIN * p.min).toFixed(8)} ${p.name}`)), 'Subject To'];

  for (const zone of input.zones) {
    const mine = pairs.filter((p) => p.zone === zone.id);
    if (mine.length) out.push(` d${zoneIdx[zone.id]}:`, wrap(mine.map((p) => p.name)), `  <= ${caps[zone.id].toFixed(6)}`);
  }
  for (const site of sites) {
    const mine = pairs.filter((p) => p.site === site.id);
    if (mine.length) out.push(` c${siteIdx[site.id]}:`, wrap(mine.map((p) => p.name)), `  - ${siteVar[site.id]} <= 0`);
  }
  out.push(' tot:', wrap(sites.map((s) => siteVar[s.id])), `  <= ${total}`);
  if (floorApplies(input)) {
    floorTehsils(input).forEach((tehsil, i) => {
      out.push(` fl${i}:`, wrap(sites.filter((s) => s.tehsil === tehsil).map((s) => siteVar[s.id])), '  >= 1');
    });
  }
  out.push('Bounds');
  const kept = reserves(input);
  for (const site of sites) out.push(` ${kept[site.id] ?? 0} <= ${siteVar[site.id]} <= ${total}`);
  out.push('General', ' ' + sites.map((s) => siteVar[s.id]).join(' '), 'End');

  return { lp: out.join('\n'), siteVar, pairs };
}

/** Exact plan from HiGHS. Any failure to load or solve falls back to the greedy planner. */
export async function solvePlan(input: PlanInput, loadSolver: () => Promise<LpSolver>): Promise<PlanResult> {
  const sites = eligibleSites(input);
  if (totalCourses(input) === 0 || sites.length === 0) return greedyPlan(input);
  const { lp, siteVar, pairs } = buildLP(input);
  if (pairs.length === 0) return greedyPlan(input);

  try {
    const solver = await loadSolver();
    const started = performance.now();
    const result = solver.solve(lp, { output_flag: false });
    const ms = performance.now() - started;
    if (result.Status !== 'Optimal') throw new Error(`solver status: ${result.Status}`);

    const courses: Record<string, number> = {};
    for (const s of sites) courses[s.id] = Math.max(0, Math.round(primal(result.Columns[siteVar[s.id]])));
    const placed = Object.values(courses).reduce((a, b) => a + b, 0);
    // Recompute from exact weights: the LP text carries rounded coefficients.
    const value = pairs.reduce((sum, p) => sum + p.w * primal(result.Columns[p.name]), 0);
    return {
      solver: 'highs',
      ms,
      courses,
      value,
      unusedVials: input.totalVials - placed * ASV_VIALS_PER_COURSE,
      excluded: exclusions(input),
      floorApplied: floorApplies(input),
      served: evaluatePlacement(input, courses).served,
    };
  } catch {
    return greedyPlan(input);
  }
}
