import { availabilityProbability, type Trust } from './availability';
import {
  AGE_BANDS_H, ARV_VISITS_PER_VIAL, ASV_VIALS_PER_COURSE, DAY_END, DAY_START, MAX_TRAVEL_MIN, ONE_REPORT_FACTOR, RECHECK_FACTOR, REPORT_OUT_HOURS, REPORTS_TO_BLOCK,
  VACCINE_FIRST_MIN_SAVING,
} from './constants';
import type { Bite, Facility, FacilityState, Hold, Med, Need } from './types';

const HOUR_MS = 3_600_000;

export type BlockReason = 'no_stock' | 'not_enough' | 'no_doctor_now' | 'fridge' | 'reported_out';
export type ReasonKey = 'in_stock' | 'doctor_now' | 'fresh' | 'ageing' | 'stale' | 'recheck' | 'patient_confirmed' | 'one_report' | 'last_units' | 'free';

export interface RankInput {
  bite: Bite;
  patients: number;
  category: 2 | 3 | null;
  facilities: Facility[];
  states: Record<string, FacilityState>;
  holds: Hold[];
  now: number;
  /** Hour of day, 0 to 23, at the facilities. */
  hour: number;
  /** Minutes from the patient to each facility. */
  travelMin: Record<string, number>;
  /** Minutes between two facilities, for the cost of being sent on. */
  betweenMin: (a: string, b: string) => number;
  /** Units of a medicine a facility usually uses in a day (from the forecast). Optional. */
  usePerDay?: (facilityId: string, med: Med) => number;
}

export interface Option {
  facility: Facility;
  travelMin: number;
  /** Chance the medicine is really there on arrival, 0 to 1, from the availability model. */
  confidence: number;
  /** Travel time plus the expected cost of a wasted trip. This is what we sort by. */
  expectedMin: number;
  ageHours: number;
  stale: boolean;
  /** One patient has reported the medicine missing and staff have not answered yet. */
  reported: boolean;
  /** The fridge failed earlier and staff have not re-checked the medicine since. */
  recheck: boolean;
  /** Old count, an unanswered report or an unchecked fridge failure: worth a phone call before setting out. */
  callFirst: boolean;
  available: Need;
  reasons: ReasonKey[];
}

export interface Blocked {
  facility: Facility;
  travelMin: number;
  why: BlockReason;
  /** The medicine that is missing or short, when that is the reason. */
  med?: Med;
}

export interface SplitPart {
  facility: Facility;
  patients: number;
  travelMin: number;
}

export interface RankResult {
  need: Need;
  options: Option[];
  blocked: Blocked[];
  /** When no single facility can treat the whole group. */
  split: SplitPart[] | null;
  /** Nearest 24-hour hospital, offered when nothing has confirmed stock. */
  fallback: { facility: Facility; travelMin: number } | null;
  /**
   * Category 3 dog bites only: a much closer centre that has the vaccine but not the antibody shot.
   * Shown as a choice with the full option; a doctor there decides about the antibody shot.
   */
  vaccineOnly: { facility: Facility; travelMin: number } | null;
}

/** What the facility must have on the shelf to treat this group. */
export function needFor(bite: Bite, patients: number, category: 2 | 3 | null): Need {
  if (bite === 'snake') return { asv: patients * ASV_VIALS_PER_COURSE };
  const need: Need = { arv: Math.ceil(patients / ARV_VISITS_PER_VIAL) };
  if (category === 3) need.rig = patients;
  return need;
}

export function onDuty(f: Facility, s: FacilityState, hour: number): boolean {
  if (!s.doctorPresent) return false;
  return f.doctor === '24h' || (hour >= DAY_START && hour < DAY_END);
}

/**
 * Why a facility cannot treat anyone right now, whatever its stock: a failed fridge or no doctor
 * on duty. The ranking sets such places aside, and a family already on the way is told at once.
 */
export function cannotTreatNow(f: Facility, s: FacilityState, hour: number): 'fridge' | 'no_doctor_now' | null {
  if (!s.fridgeOk) return 'fridge';
  if (!onDuty(f, s, hour)) return 'no_doctor_now';
  return null;
}

/** Stock on the shelf minus what is being held for patients already on the way. */
export function availableUnits(facilityId: string, med: Med, s: FacilityState, holds: Hold[], now: number): number {
  // One pass over the holds, with no throwaway array: this runs for every facility on every ranking.
  let held = 0;
  for (const h of holds) if (h.facilityId === facilityId && h.med === med && h.expiresAt > now) held += h.units;
  return Math.max(0, s.stock[med] - held);
}

/** Hours since anyone (staff or a treated patient) last confirmed the counts. */
export function dataAgeHours(s: FacilityState, now: number): number {
  return Math.max(0, now - Math.max(s.updatedAt, s.verifiedAt ?? 0)) / HOUR_MS;
}

export function isStale(ageHours: number): boolean {
  return ageHours > AGE_BANDS_H[2];
}

/** Patient reports that the medicine was missing, still unanswered by staff and still recent. */
export function activeReports(s: FacilityState, med: Med, now: number): number {
  const at = s.reportedOut[med];
  if (at == null || at <= s.updatedAt || now - at > REPORT_OUT_HOURS * HOUR_MS) return 0;
  return s.reports[med] ?? 1;
}

export interface Signals {
  /** Unanswered patient reports that this medicine was missing. */
  reports?: number;
  /** The facility's record with patients. */
  trust?: Trust;
  /** Patients' worth of this medicine the facility usually uses in a day. */
  usePerDay?: number;
}

/**
 * Chance the medicine is really on the shelf. The number comes from the learned availability
 * model; patient reports adjust it by fixed, stated rules.
 */
export function confidence(avail: number, need: number, ageHours: number, signals: Signals = {}): number {
  const reports = signals.reports ?? 0;
  if (reports >= REPORTS_TO_BLOCK) return 0.05;
  const p = availabilityProbability(need > 0 ? avail / need : 8, ageHours, signals.usePerDay ?? 0, signals.trust);
  return reports === 1 ? p * ONE_REPORT_FACTOR : p;
}

/** How many patients of this kind the facility could treat with what is available. */
function capacity(bite: Bite, category: 2 | 3 | null, avail: Record<Med, number>): number {
  if (bite === 'snake') return Math.floor(avail.asv / ASV_VIALS_PER_COURSE);
  const byVaccine = avail.arv * ARV_VISITS_PER_VIAL;
  return category === 3 ? Math.min(byVaccine, avail.rig) : byVaccine;
}

/**
 * Ranks facilities by expected time to actual treatment:
 *   travel time + (1 - confidence) x detour to the next facility that could treat this patient.
 * Facilities that cannot treat the patient right now are returned separately with the reason.
 * The rule and its hard limits are fixed. Only the confidence number is learned.
 */
export function rankFacilities(input: RankInput): RankResult {
  const { bite, patients, category, facilities, states, holds, now, hour, travelMin, betweenMin, usePerDay } = input;
  const need = needFor(bite, patients, category);
  const meds = Object.keys(need) as Med[];

  const blocked: Blocked[] = [];
  const candidates: { f: Facility; s: FacilityState; avail: Record<Med, number>; t: number }[] = [];
  const partial: { f: Facility; cap: number; t: number }[] = [];

  for (const f of facilities) {
    const s = states[f.id];
    const t = travelMin[f.id];
    if (!s || t == null || t > MAX_TRAVEL_MIN) continue;

    const avail: Record<Med, number> = {
      asv: availableUnits(f.id, 'asv', s, holds, now),
      arv: availableUnits(f.id, 'arv', s, holds, now),
      rig: availableUnits(f.id, 'rig', s, holds, now),
    };

    let why: BlockReason | null = null;
    let med: Med | undefined;
    if ((med = meds.find((m) => avail[m] === 0))) why = 'no_stock';
    else if ((med = meds.find((m) => activeReports(s, m, now) >= REPORTS_TO_BLOCK))) why = 'reported_out';
    else if ((why = cannotTreatNow(f, s, hour))) med = undefined;
    else if ((med = meds.find((m) => avail[m] < need[m]!))) why = 'not_enough';

    if (why) {
      blocked.push({ facility: f, travelMin: t, why, med });
      if (why === 'not_enough') {
        const cap = capacity(bite, category, avail);
        if (cap > 0) partial.push({ f, cap, t });
      }
    } else {
      candidates.push({ f, s, avail, t });
    }
  }

  const options: Option[] = candidates.map(({ f, s, avail, t }) => {
    const ageHours = dataAgeHours(s, now);
    const reported = meds.some((m) => activeReports(s, m, now) > 0);
    const recheck = !!s.recheck;
    const conf = (recheck ? RECHECK_FACTOR : 1) * Math.min(
      ...meds.map((m) =>
        confidence(avail[m], need[m]!, ageHours, {
          reports: activeReports(s, m, now),
          trust: s.trust,
          usePerDay: usePerDay ? usePerDay(f.id, m) / need[m]! : 0,
        }),
      ),
    );
    const others = candidates.filter((c) => c.f.id !== f.id);
    const detour = others.length ? Math.min(...others.map((c) => betweenMin(f.id, c.f.id))) : 60;

    const stale = isStale(ageHours);
    const reasons: ReasonKey[] = ['in_stock', 'doctor_now'];
    if (reported) reasons.push('one_report');
    else if (recheck) reasons.push('recheck');
    else if (s.verifiedAt != null && s.verifiedAt >= s.updatedAt) reasons.push('patient_confirmed');
    else reasons.push(stale ? 'stale' : ageHours > AGE_BANDS_H[1] ? 'ageing' : 'fresh');
    if (meds.some((m) => avail[m] < need[m]! * 2)) reasons.push('last_units');
    if (f.sector === 'public') reasons.push('free');

    return {
      facility: f,
      travelMin: t,
      confidence: conf,
      expectedMin: t + (1 - conf) * detour,
      ageHours,
      stale,
      reported,
      recheck,
      callFirst: stale || reported || recheck,
      available: Object.fromEntries(meds.map((m) => [m, avail[m]])) as Need,
      reasons,
    };
  });
  options.sort((a, b) => a.expectedMin - b.expectedMin || a.travelMin - b.travelMin);
  blocked.sort((a, b) => a.travelMin - b.travelMin);

  let split: SplitPart[] | null = null;
  if (options.length === 0 && patients > 1) {
    partial.sort((a, b) => a.t - b.t);
    const parts: SplitPart[] = [];
    let left = patients;
    for (const p of partial) {
      if (left <= 0) break;
      const take = Math.min(left, p.cap);
      parts.push({ facility: p.f, patients: take, travelMin: p.t });
      left -= take;
    }
    if (left <= 0) split = parts;
  }

  let fallback: RankResult['fallback'] = null;
  if (options.length === 0) {
    const always = facilities
      .filter((f) => f.doctor === '24h' && travelMin[f.id] != null)
      .sort((a, b) => travelMin[a.id] - travelMin[b.id])[0];
    if (always) fallback = { facility: always, travelMin: travelMin[always.id] };
  }

  // A category 3 bite needs both medicines. If the only thing a much closer centre lacks is the
  // antibody shot, say so: starting the vaccine sooner may matter, and a doctor there can decide.
  let vaccineOnly: RankResult['vaccineOnly'] = null;
  if (bite === 'dog' && category === 3) {
    const limit = options.length ? options[0].travelMin - VACCINE_FIRST_MIN_SAVING : Infinity;
    const vaccineNeed = need.arv!;
    const near = blocked
      .filter((b) => b.med === 'rig' && (b.why === 'no_stock' || b.why === 'not_enough') && b.travelMin <= limit)
      .filter((b) => {
        const s = states[b.facility.id];
        return (
          s.fridgeOk &&
          onDuty(b.facility, s, hour) &&
          availableUnits(b.facility.id, 'arv', s, holds, now) >= vaccineNeed &&
          activeReports(s, 'arv', now) === 0
        );
      })[0];
    if (near) vaccineOnly = { facility: near.facility, travelMin: near.travelMin };
  }

  return { need, options, blocked, split, fallback, vaccineOnly };
}
