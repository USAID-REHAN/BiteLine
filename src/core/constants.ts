import type { Med, Terrain } from './types';

/**
 * Every planning number in one place. These are assumptions for a prototype,
 * chosen from published guidance where possible. Clinicians and the district
 * health authority must review them before any pilot.
 */

/** Vials in one antivenom treatment course (planning assumption; real doses vary by case). */
export const ASV_VIALS_PER_COURSE = 10;

/** How long stock is held for a patient who tapped "I'm going". */
export const HOLD_MINUTES = 90;

/** Hours a 'day' facility has a doctor on duty. */
export const DAY_START = 8;
export const DAY_END = 20;

/** Beyond this travel time a site is not offered and the solver gives no credit. */
export const MAX_TRAVEL_MIN = 240;
/** Full benefit up to here... */
export const FULL_BENEFIT_MIN = 60;
/** ...falling in a straight line to this value at MAX_TRAVEL_MIN. */
export const MIN_BENEFIT = 0.2;

/**
 * Fair-share rule for the placement plan: when stock covers only a fraction of need, no zone is
 * planned more than that fraction of its own demand, times this slack.
 */
export const FAIR_SHARE_SLACK = 1.25;

/** WHO one-week, three-visit intradermal rabies regimen: days 0, 3 and 7. */
export const PEP_DAYS = [0, 3, 7] as const;
/** Intradermal visits one opened vaccine vial can serve in a session before it must be discarded. */
export const ARV_VISITS_PER_VIAL = 4;

/** Age of the last stock update, in hours: fresh, ok, ageing, stale, very stale. */
export const AGE_BANDS_H = [6, 24, 48, 96] as const;
/** How much we trust a count of that age. */
export const AGE_FACTORS = [1, 0.95, 0.85, 0.6, 0.4] as const;
/** A patient "not there" report counts for this long unless staff update again. */
export const REPORT_OUT_HOURS = 24;
/**
 * One report lowers a facility's rank and asks the next family to call first. It takes this many
 * to stop sending people there, so one mistaken or malicious tap cannot remove a hospital.
 */
export const REPORTS_TO_BLOCK = 2;
/** How much one unconfirmed report cuts the chance we assign to "the medicine is there". */
export const ONE_REPORT_FACTOR = 0.35;
/**
 * After a fridge failure, stock is not trusted again until staff re-check it: until then the
 * chance we assign to "the medicine is there" is cut by this factor and families are asked to call.
 */
export const RECHECK_FACTOR = 0.5;
/** Staff can undo a stock change for this long. */
export const UNDO_MINUTES = 10;
/** Offer a closer vaccine-only centre when the nearest with both medicines is this much farther. */
export const VACCINE_FIRST_MIN_SAVING = 30;

/** Expiry warning window. */
export const EXPIRY_WARN_DAYS = 60;

/** Straight-line distance within which someone is treated as "at" a help point. */
export const HELP_POINT_RADIUS_KM = 2.5;

/** OSRM gives free-flow car times; multiply for real roads, loading a patient, and night driving. */
export const ROAD_REALISM_FACTOR = 1.3;

/**
 * Antivenom-needing snakebites per 100,000 people per year, by terrain.
 * Bite incidence is scaled from the last official national count (about 40,000 a year);
 * we assume 1 in 5 bites needs antivenom. Farm land carries most of the burden.
 */
export const ASV_CASES_PER_100K: Record<Terrain, number> = { urban: 0.6, agri: 4.6, hill: 3.2 };

/** Relative rise in the monsoon months (June to September), by terrain. Assumption from seasonal reports. */
export const MONSOON_MULTIPLIER: Record<Terrain, number> = { urban: 1.2, agri: 1.8, hill: 1.4 };

/** Dog bites per 100,000 people per year (from Sindh's 2025 count of about 285,000). */
export const DOG_BITES_PER_100K = 500;

export const MED_LABEL: Record<Med, string> = {
  asv: 'Antivenom',
  arv: 'Rabies vaccine',
  rig: 'Antibody shot (RIG)',
};

/** Bump when the saved state shape changes; older saved state is replaced by seed data. */
export const STATE_VERSION = 5;
