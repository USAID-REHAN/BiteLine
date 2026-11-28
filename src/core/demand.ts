import { ASV_CASES_PER_100K, DOG_BITES_PER_100K, MONSOON_MULTIPLIER, PEP_DAYS } from './constants';
import type { Zone } from './types';

/**
 * Expected snakebite patients a year who need antivenom, for one zone.
 * A model built from published national figures and terrain, not from bite reports.
 * Real reports from the helper flow would replace it over time.
 */
export function annualCourses(zone: Zone, monsoon = false): number {
  const base = (zone.pop / 100_000) * ASV_CASES_PER_100K[zone.terrain];
  return monsoon ? base * MONSOON_MULTIPLIER[zone.terrain] : base;
}

export function regionCourses(zones: Zone[], monsoon = false): number {
  return zones.reduce((sum, z) => sum + annualCourses(z, monsoon), 0);
}

/** Expected rabies vaccine visits a day from one zone: dog bites a day times three visits each. */
export function vaccineVisitsPerDay(zone: Zone): number {
  return ((zone.pop / 100_000) * DOG_BITES_PER_100K * PEP_DAYS.length) / 365;
}
