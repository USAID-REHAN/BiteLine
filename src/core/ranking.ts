import {
  AGE_BANDS_H, AGE_FACTORS, ARV_VISITS_PER_VIAL, ASV_VIALS_PER_COURSE, DAY_END, DAY_START, MAX_TRAVEL_MIN, REPORT_OUT_HOURS,
} from './constants';
import type { Bite, Facility, FacilityState, Hold, Med, Need } from './types';

const HOUR_MS = 3_600_000;

export type BlockReason = 'no_stock' | 'not_enough' | 'no_doctor_now' | 'fridge' | 'reported_out';
export type ReasonKey = 'in_stock' | 'doctor_now' | 'fresh' | 'ageing' | 'stale' | 'patient_confirmed' | 'last_units' | 'free';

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
}

export interface Option {
  facility: Facility;
  travelMin: number;
  /** Chance the medicine is really there on arrival, 0 to 1. */
  confidence: number;
  /** Travel time plus the expected cost of a wasted trip. This is what we sort by. */
  expectedMin: number;
  ageHours: number;
  stale: boolean;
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

/** Stock on the shelf minus what is being held for patients already on the way. */
export function availableUnits(facilityId: string, med: Med, s: FacilityState, holds: Hold[], now: number): number {
  const held = holds
    .filter((h) => h.facilityId === facilityId && h.med === med && h.expiresAt > now)
    .reduce((sum, h) => sum + h.units, 0);
  return Math.max(0, s.stock[med] - held);
}

/** Hours since anyone (staff or a treated patient) last confirmed the counts. */
export function dataAgeHours(s: FacilityState, now: number): number {
  return Math.max(0, now - Math.max(s.updatedAt, s.verifiedAt ?? 0)) / HOUR_MS;
}

export function isStale(ageHours: number): boolean {
  return ageHours > AGE_BANDS_H[2];
}

/** Chance the medicine is really on the shelf, from how deep the stock is and how old the count is. */
export function confidence(avail: number, need: number, ageHours: number, reportedOut: boolean): number {
  if (reportedOut) return 0.1;
  const depth = need > 0 ? avail / need : 3;
  const depthFactor = depth >= 3 ? 0.98 : depth >= 2 ? 0.95 : 0.88;
  const band = AGE_BANDS_H.findIndex((limit) => ageHours <= limit);
  const ageFactor = AGE_FACTORS[band === -1 ? AGE_BANDS_H.length : band];
  return depthFactor * ageFactor;
}

function reportedOutRecently(s: FacilityState, med: Med, now: number): boolean {
  const at = s.reportedOut[med];
  return at != null && at > s.updatedAt && now - at <= REPORT_OUT_HOURS * HOUR_MS;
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
 */
export function rankFacilities(input: RankInput): RankResult {
  const { bite, patients, category, facilities, states, holds, now, hour, travelMin, betweenMin } = input;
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
    else if ((med = meds.find((m) => reportedOutRecently(s, m, now)))) why = 'reported_out';
    else if (!s.fridgeOk) why = 'fridge';
    else if (!onDuty(f, s, hour)) why = 'no_doctor_now';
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
    const conf = Math.min(...meds.map((m) => confidence(avail[m], need[m]!, ageHours, false)));
    const others = candidates.filter((c) => c.f.id !== f.id);
    const detour = others.length ? Math.min(...others.map((c) => betweenMin(f.id, c.f.id))) : 60;

    const stale = isStale(ageHours);
    const reasons: ReasonKey[] = ['in_stock', 'doctor_now'];
    if (s.verifiedAt != null && s.verifiedAt >= s.updatedAt) reasons.push('patient_confirmed');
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

  return { need, options, blocked, split, fallback };
}
