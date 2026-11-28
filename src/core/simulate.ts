import { ARV_VISITS_PER_VIAL, MAX_TRAVEL_MIN, PEP_DAYS } from './constants';

/** Small seeded random generator, so every run of a simulation can be reproduced exactly. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(rng: () => number, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) {
    // Normal approximation for large means (Box-Muller).
    const n = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * n));
  }
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rng();
  while (p > limit) {
    k++;
    p *= rng();
  }
  return k;
}

export interface SimInput {
  zones: { id: string; demand: number }[];
  /** Whole courses per site. */
  placement: Record<string, number>;
  /** Every facility a family might try, stocked or not. */
  allFacilityIds: string[];
  minutes: (zoneId: string, facilityId: string) => number;
  between: (a: string, b: string) => number;
  runs: number;
  seed: number;
}

export interface SimOutcome {
  /** Average patients needing antivenom per simulated year. */
  patients: number;
  /** Shares of patients, adding up to 1. */
  within60: number;
  within120: number;
  later: number;
  untreated: number;
  /** Median minutes to antivenom among those treated; null if nobody was. */
  medianMin: number | null;
  /** Average facilities visited that could not treat the patient. */
  wastedTrips: number;
}

const MAX_TRIES = 4;

/**
 * Simulates a year of snakebites many times over.
 *
 * 'informed'      families go straight to the nearest site that still has a course (BiteLine).
 * 'door_to_door'  families try the nearest facility, then the next nearest, with no idea who has stock (today).
 *
 * Estimates, not proof: demand is modelled, and each site's yearly allotment is used first come, first served.
 */
export function simulateAntivenom(input: SimInput, mode: 'informed' | 'door_to_door'): SimOutcome {
  return simulateWithTimes(input, mode).outcome;
}

/**
 * The same simulation, also returning each simulated patient's minutes to antivenom (null when
 * untreated), in the order they were drawn. Patients are drawn before anyone is routed, so the same
 * seed and zones give the same patients in every mode and placement: lists can be compared entry
 * by entry.
 */
export function simulateWithTimes(input: SimInput, mode: 'informed' | 'door_to_door'): { outcome: SimOutcome; times: (number | null)[] } {
  const rng = mulberry32(input.seed);
  const perPatient: (number | null)[] = [];
  const stockedSites = Object.keys(input.placement).filter((id) => input.placement[id] > 0);
  let patients = 0;
  let c60 = 0;
  let c120 = 0;
  let cLater = 0;
  let cNone = 0;
  let wasted = 0;
  const times: number[] = [];

  for (let run = 0; run < input.runs; run++) {
    const left: Record<string, number> = { ...input.placement };
    const queue: string[] = [];
    for (const zone of input.zones) {
      const n = poisson(rng, zone.demand);
      for (let i = 0; i < n; i++) queue.push(zone.id);
    }
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }

    for (const zone of queue) {
      patients++;
      let treatedAt: number | null = null;

      if (mode === 'informed') {
        let best = Infinity;
        let bestSite = '';
        for (const site of stockedSites) {
          if (left[site] <= 0) continue;
          const t = input.minutes(zone, site);
          if (t < best) {
            best = t;
            bestSite = site;
          }
        }
        if (bestSite && best <= MAX_TRAVEL_MIN) {
          left[bestSite]--;
          treatedAt = best;
        }
      } else {
        const visited = new Set<string>();
        let here: string | null = null;
        let elapsed = 0;
        for (let tries = 0; tries < MAX_TRIES; tries++) {
          let next = '';
          let leg = Infinity;
          for (const f of input.allFacilityIds) {
            if (visited.has(f)) continue;
            const t = here === null ? input.minutes(zone, f) : input.between(here, f);
            if (t < leg) {
              leg = t;
              next = f;
            }
          }
          if (!next || elapsed + leg > MAX_TRAVEL_MIN) break;
          elapsed += leg;
          visited.add(next);
          here = next;
          if ((left[next] ?? 0) > 0) {
            left[next]--;
            treatedAt = elapsed;
            break;
          }
          wasted++;
        }
      }

      perPatient.push(treatedAt);
      if (treatedAt === null) cNone++;
      else {
        times.push(treatedAt);
        if (treatedAt <= 60) c60++;
        else if (treatedAt <= 120) c120++;
        else cLater++;
      }
    }
  }

  times.sort((a, b) => a - b);
  const share = (n: number) => (patients ? n / patients : 0);
  return {
    outcome: {
      patients: patients / input.runs,
      within60: share(c60),
      within120: share(c120),
      later: share(cLater),
      untreated: patients ? share(cNone) : 1,
      medianMin: times.length ? times[Math.floor(times.length / 2)] : null,
      wastedTrips: share(wasted),
    },
    times: perPatient,
  };
}

/**
 * Median minutes to antivenom in each scenario, counting only the patients every scenario treated.
 * The plain median is misleading across scenarios: one that also reaches patients who used to go
 * untreated, often the furthest away, raises its median while making nobody wait longer.
 */
export function sharedMedians(scenarios: (number | null)[][]): { medians: (number | null)[]; share: number } {
  if (scenarios.length === 0) return { medians: [], share: 0 };
  const n = Math.min(...scenarios.map((s) => s.length));
  const kept: number[][] = scenarios.map(() => []);
  for (let i = 0; i < n; i++) {
    if (scenarios.some((s) => s[i] == null)) continue;
    scenarios.forEach((s, k) => kept[k].push(s[i]!));
  }
  const medians = kept.map((list) => {
    if (!list.length) return null;
    const sorted = [...list].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  });
  return { medians, share: n ? kept[0].length / n : 0 };
}

/** Expected vials opened in a day at a centre that sees on average this many vaccine visits a day. */
function expectedVialsPerDay(visitsPerDay: number): number {
  if (visitsPerDay <= 0) return 0;
  const max = Math.ceil(visitsPerDay + 12 * Math.sqrt(visitsPerDay) + 30);
  let p = Math.exp(-visitsPerDay);
  let expected = 0;
  for (let n = 1; n <= max; n++) {
    p *= visitsPerDay / n;
    expected += p * Math.ceil(n / ARV_VISITS_PER_VIAL);
  }
  return expected;
}

/**
 * Rabies vaccine vials used per patient over the three-visit course.
 * An opened vial serves up to four intradermal visits but must be discarded the same day,
 * so a quiet clinic opens a vial for almost every visit while a busy centre shares them.
 */
export function vialsPerPatient(visitsPerDay: number): number {
  if (visitsPerDay <= 0) return PEP_DAYS.length;
  return (expectedVialsPerDay(visitsPerDay) / visitsPerDay) * PEP_DAYS.length;
}

export interface HubRow {
  centres: number;
  vialsPerPatient: number;
  vialsPerYear: number;
  avgTravelMin: number;
}

/** What happens to vaccine use and travel time as vaccination is concentrated in fewer, busier centres. */
export function vaccineHubScenario(
  zones: { id: string; visitsPerDay: number }[],
  centresBySize: string[],
  counts: number[],
  minutes: (zoneId: string, facilityId: string) => number,
): HubRow[] {
  const totalVisits = zones.reduce((sum, z) => sum + z.visitsPerDay, 0);
  return counts.map((n) => {
    const chosen = centresBySize.slice(0, n);
    const load: Record<string, number> = {};
    let travel = 0;
    for (const zone of zones) {
      let best = chosen[0];
      let bestMin = Infinity;
      for (const c of chosen) {
        const t = minutes(zone.id, c);
        if (t < bestMin) {
          bestMin = t;
          best = c;
        }
      }
      load[best] = (load[best] ?? 0) + zone.visitsPerDay;
      travel += zone.visitsPerDay * bestMin;
    }
    const vialsPerDay = Object.values(load).reduce((sum, visits) => sum + expectedVialsPerDay(visits), 0);
    const patientsPerDay = totalVisits / PEP_DAYS.length;
    return {
      centres: chosen.length,
      vialsPerPatient: vialsPerDay / patientsPerDay,
      vialsPerYear: Math.round(vialsPerDay * 365),
      avgTravelMin: travel / totalVisits,
    };
  });
}
