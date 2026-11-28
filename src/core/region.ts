import { FACILITIES, ZONES } from '../data/places';
import { ASV_VIALS_PER_COURSE, FAIR_SHARE_SLACK } from './constants';
import { annualCourses, vaccineVisitsPerDay } from './demand';
import { facilityToFacilityMin, zoneToFacilityMin } from './geo';
import { evaluatePlacement, planSite, type Evaluation, type PlanInput } from './optimizer';
import { simulateAntivenom, vaccineHubScenario, type HubRow, type SimInput, type SimOutcome } from './simulate';
import { suggestTransfers, targetVials, type Transfer, type TransferSite } from './transfers';
import type { FacilityState } from './types';

/** Glue between the pilot region's data and the generic planning, transfer and simulation modules. */

export interface PlanOptions {
  monsoon: boolean;
  equityFloor: boolean;
  /** Multiplies the vials available, to explore "what would more supply buy". */
  supplyFactor?: number;
}

export function totalAntivenom(states: Record<string, FacilityState>): number {
  return FACILITIES.reduce((sum, f) => sum + (states[f.id]?.stock.asv ?? 0), 0);
}

export function buildPlanInput(states: Record<string, FacilityState>, opts: PlanOptions): PlanInput {
  return {
    zones: ZONES.map((z) => ({ id: z.id, demand: annualCourses(z, opts.monsoon) })),
    sites: FACILITIES.map((f) => planSite(f, states[f.id])),
    minutes: zoneToFacilityMin,
    totalVials: Math.round(totalAntivenom(states) * (opts.supplyFactor ?? 1)),
    equityFloor: opts.equityFloor,
    fairShareSlack: FAIR_SHARE_SLACK,
  };
}

/** Tehsils with no site that may hold antivenom right now (for example, the only fridge is down). */
export function tehsilsWithoutStore(input: PlanInput): string[] {
  const all = [...new Set(input.sites.map((s) => s.tehsil))];
  return all.filter((t) => !input.sites.some((s) => s.eligible && s.tehsil === t));
}

/** Whole courses usable where they sit today: only at sites allowed to give antivenom. */
export function currentCourses(states: Record<string, FacilityState>, input: PlanInput): Record<string, number> {
  const out: Record<string, number> = {};
  for (const site of input.sites) {
    if (!site.eligible) continue;
    out[site.id] = Math.floor((states[site.id]?.stock.asv ?? 0) / ASV_VIALS_PER_COURSE);
  }
  return out;
}

export function evaluateCurrent(states: Record<string, FacilityState>, input: PlanInput): Evaluation {
  return evaluatePlacement(input, currentCourses(states, input));
}

/** Antivenom that cannot treat anyone where it sits: at an excluded site, or short of a whole course. */
export function strandedVials(states: Record<string, FacilityState>, input: PlanInput): number {
  let stranded = 0;
  for (const site of input.sites) {
    const asv = states[site.id]?.stock.asv ?? 0;
    stranded += site.eligible ? asv % ASV_VIALS_PER_COURSE : asv;
  }
  return stranded;
}

export function transfersForPlan(states: Record<string, FacilityState>, input: PlanInput, courses: Record<string, number>): Transfer[] {
  const current: Record<string, number> = Object.fromEntries(FACILITIES.map((f) => [f.id, states[f.id]?.stock.asv ?? 0]));
  const sites: TransferSite[] = input.sites.map((s) => ({
    id: s.id,
    eligible: s.eligible,
    why: s.excluded === 'no_24h_doctor' ? 'no_doctor' : s.excluded,
  }));
  return suggestTransfers(current, targetVials(courses, totalAntivenom(states)), sites, facilityToFacilityMin);
}

export interface SimComparison {
  today: SimOutcome;
  routingOnly: SimOutcome;
  routingAndPlan: SimOutcome;
}

/** Today (no information) against BiteLine routing, and BiteLine routing plus the placement plan. */
export function compareStrategies(
  input: PlanInput,
  current: Record<string, number>,
  planned: Record<string, number>,
  runs = 300,
  seed = 2026,
): SimComparison {
  const base: Omit<SimInput, 'placement'> = {
    zones: input.zones,
    allFacilityIds: FACILITIES.map((f) => f.id),
    minutes: zoneToFacilityMin,
    between: facilityToFacilityMin,
    runs,
    seed,
  };
  return {
    today: simulateAntivenom({ ...base, placement: current }, 'door_to_door'),
    routingOnly: simulateAntivenom({ ...base, placement: current }, 'informed'),
    routingAndPlan: simulateAntivenom({ ...base, placement: planned }, 'informed'),
  };
}

const SIZE_ORDER = ['teaching', 'dhq', 'thq', 'rhc', 'cantonment', 'private'];

/** Vaccine use as vaccination is concentrated into fewer centres, largest facilities first. */
export function vaccineHubRows(counts: number[]): HubRow[] {
  const zones = ZONES.map((z) => ({ id: z.id, visitsPerDay: vaccineVisitsPerDay(z) }));
  const bySize = [...FACILITIES]
    .filter((f) => f.sector === 'public')
    .sort((a, b) => SIZE_ORDER.indexOf(a.kind) - SIZE_ORDER.indexOf(b.kind) || Number(b.rabiesCentre) - Number(a.rabiesCentre))
    .map((f) => f.id);
  return vaccineHubScenario(zones, bySize, counts.map((c) => Math.min(c, bySize.length)), zoneToFacilityMin);
}

export const PUBLIC_FACILITY_COUNT = FACILITIES.filter((f) => f.sector === 'public').length;
