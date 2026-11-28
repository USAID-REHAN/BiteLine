import { FACILITIES, FACILITY_BY_ID } from '../data/places';
import { HOLD_MINUTES, MED_LABEL, STATE_VERSION, UNDO_MINUTES } from './constants';
import { needFor } from './ranking';
import type { Bite, Case, FacilityState, Hold, LogEntry, Med } from './types';

/**
 * The shared, live state of the system and every way it can change.
 * These are pure functions: (world, input, time) -> new world. The React store wraps them.
 */
export interface World {
  version: number;
  seededAt: number;
  states: Record<string, FacilityState>;
  holds: Hold[];
  cases: Case[];
  /** Activity record, newest first. */
  log: LogEntry[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MEDS: Med[] = ['asv', 'arv', 'rig'];
const LOG_LIMIT = 150;

/** [antivenom, vaccine, antibody] vials, hours since last update, antivenom shelf life in days. */
const SEED: Record<string, { stock: [number, number, number]; ageH: number; asvDays?: number; fridgeOk?: boolean }> = {
  // Rawalpindi city: where the antivenom is today
  hfh: { stock: [150, 60, 12], ageH: 2, asvDays: 276 },
  bbh: { stock: [120, 45, 8], ageH: 5, asvDays: 123 },
  dhq_rwp: { stock: [90, 80, 15], ageH: 1, asvDays: 48 },
  cgh: { stock: [0, 25, 0], ageH: 4 },
  // The October story: private hospitals out of vaccine, public ones stocked
  pvt_saddar: { stock: [0, 0, 0], ageH: 3 },
  pvt_satellite: { stock: [0, 0, 0], ageH: 9 },
  pvt_gt: { stock: [0, 4, 0], ageH: 70 },
  rhc_chakri: { stock: [0, 6, 0], ageH: 26 },
  thq_gk: { stock: [30, 50, 6], ageH: 20, asvDays: 184 },
  rhc_mandra: { stock: [7, 5, 0], ageH: 30, asvDays: 245 },
  rhc_daultala: { stock: [0, 0, 0], ageH: 12 },
  thq_kahuta: { stock: [0, 30, 2], ageH: 7 },
  thq_kallar: { stock: [0, 28, 0], ageH: 6 },
  rhc_choha: { stock: [0, 0, 0], ageH: 40 },
  thq_kotli: { stock: [0, 20, 0], ageH: 10 },
  rhc_lehtrar: { stock: [0, 3, 0], ageH: 28 },
  thq_murree: { stock: [8, 35, 4], ageH: 30, asvDays: 92 },
  rhc_phagwari: { stock: [0, 0, 0], ageH: 50 },
  thq_taxila: { stock: [20, 40, 5], ageH: 3, asvDays: 153 },
  pvt_wah: { stock: [0, 0, 0], ageH: 15 },
  dhq_attock: { stock: [60, 55, 10], ageH: 8, asvDays: 214 },
  thq_hazro: { stock: [0, 22, 0], ageH: 11 },
  rhc_rangoo: { stock: [0, 4, 0], ageH: 33 },
  thq_hassan: { stock: [3, 18, 2], ageH: 14, asvDays: 123, fridgeOk: false },
  thq_fateh: { stock: [10, 26, 3], ageH: 60, asvDays: 33 },
  thq_pindi: { stock: [0, 24, 0], ageH: 9 },
  thq_jand: { stock: [0, 15, 0], ageH: 16 },
  rhc_chhab: { stock: [0, 0, 0], ageH: 44 },
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Demo starting point: 498 antivenom vials, mostly in city hospitals. */
export function seedWorld(now: number): World {
  const states: Record<string, FacilityState> = {};
  for (const f of FACILITIES) {
    const seed = SEED[f.id] ?? { stock: [0, 0, 0], ageH: 12 };
    const [asv, arv, rig] = seed.stock;
    states[f.id] = {
      stock: { asv, arv, rig },
      expiry: {
        asv: asv > 0 ? isoDay(now + (seed.asvDays ?? 200) * DAY) : null,
        arv: arv > 0 ? isoDay(now + 210 * DAY) : null,
        rig: rig > 0 ? isoDay(now + 180 * DAY) : null,
      },
      fridgeOk: seed.fridgeOk ?? true,
      doctorPresent: true,
      updatedAt: now - seed.ageH * HOUR,
      verifiedAt: null,
      reportedOut: {},
      reports: {},
      trust: { ok: 0, bad: 0 },
    };
  }
  return { version: STATE_VERSION, seededAt: now, states, holds: [], cases: [], log: [] };
}

/** Saved state is kept only if it comes from this build and is complete; otherwise start from seed. */
export function hydrate(saved: unknown, now: number): World {
  const w = saved as Partial<World> | null;
  const ok =
    !!w &&
    typeof w === 'object' &&
    w.version === STATE_VERSION &&
    !!w.states &&
    Array.isArray(w.holds) &&
    Array.isArray(w.cases) &&
    Array.isArray(w.log) &&
    FACILITIES.every((f) => {
      const s = w.states?.[f.id];
      return !!s && !!s.stock && !!s.trust && !!s.reports && MEDS.every((m) => typeof s.stock[m] === 'number');
    });
  return ok ? (w as World) : seedWorld(now);
}

export function activeHolds(w: World, now: number): Hold[] {
  return w.holds.filter((h) => h.expiresAt > now);
}

const patch = (w: World, facilityId: string, change: Partial<FacilityState>): World => ({
  ...w,
  states: { ...w.states, [facilityId]: { ...w.states[facilityId], ...change } },
});

const record = (w: World, entry: Omit<LogEntry, 'id'>): World => ({
  ...w,
  log: [{ ...entry, id: `l${w.log.length + 1}-${entry.at.toString(36)}` }, ...w.log].slice(0, LOG_LIMIT),
});

const without = <T extends object>(obj: T, key: keyof T): T => {
  const copy = { ...obj };
  delete copy[key];
  return copy;
};

/** Sets a count, releasing the newest holds if it falls below what is promised to patients on the way. */
function setStock(w: World, facilityId: string, med: Med, qty: number, now: number): World {
  const s = w.states[facilityId];
  // Staff touching a count means they looked at the shelf: patient reports about it are answered.
  let next = patch(w, facilityId, {
    stock: { ...s.stock, [med]: qty },
    updatedAt: now,
    reportedOut: without(s.reportedOut, med),
    reports: without(s.reports, med),
  });

  const mine = activeHolds(next, now)
    .filter((h) => h.facilityId === facilityId && h.med === med)
    .sort((a, b) => b.expiresAt - a.expiresAt);
  let held = mine.reduce((sum, h) => sum + h.units, 0);
  const released = new Set<string>();
  for (const h of mine) {
    if (held <= qty) break;
    released.add(h.id);
    held -= h.units;
  }
  if (released.size) {
    const caseIds = new Set(next.holds.filter((h) => released.has(h.id)).map((h) => h.caseId));
    next = {
      ...next,
      holds: next.holds.filter((h) => !released.has(h.id)),
      cases: next.cases.map((c) => (caseIds.has(c.id) ? { ...c, flag: 'hold_released' as const } : c)),
    };
  }
  return next;
}

/** Staff tap + or -. Recorded, and reversible for a few minutes. */
export function adjustStock(w: World, facilityId: string, med: Med, delta: number, now: number): World {
  const before = w.states[facilityId].stock[med];
  const qty = Math.max(0, before + delta);
  const applied = qty - before;
  const next = setStock(w, facilityId, med, qty, now);
  if (applied === 0) return next;
  return record(next, {
    at: now,
    facilityId,
    kind: 'stock',
    med,
    delta: applied,
    text: `${MED_LABEL[med]} ${applied > 0 ? '+' : '−'}${Math.abs(applied)} (now ${qty})`,
  });
}

/** The latest stock change at a facility that can still be undone, if any. */
export function lastUndoable(w: World, facilityId: string, now: number): LogEntry | null {
  const entry = w.log.find((l) => l.facilityId === facilityId && l.kind === 'stock');
  if (!entry || entry.undone || now - entry.at > UNDO_MINUTES * 60_000) return null;
  return entry;
}

/** Reverses the last stock change: a wrong tap should cost one more tap, not a wrong hospital. */
export function undoLast(w: World, facilityId: string, now: number): World {
  const entry = lastUndoable(w, facilityId, now);
  if (!entry || !entry.med || !entry.delta) return w;
  const qty = Math.max(0, w.states[facilityId].stock[entry.med] - entry.delta);
  const next = setStock(w, facilityId, entry.med, qty, now);
  return { ...next, log: next.log.map((l) => (l.id === entry.id ? { ...l, undone: true } : l)) };
}

export function setFridge(w: World, facilityId: string, ok: boolean, now: number): World {
  return record(patch(w, facilityId, { fridgeOk: ok, updatedAt: now }), {
    at: now, facilityId, kind: 'fridge', text: ok ? 'Fridge reported working' : 'Fridge reported not working',
  });
}

export function setDoctor(w: World, facilityId: string, present: boolean, now: number): World {
  return record(patch(w, facilityId, { doctorPresent: present, updatedAt: now }), {
    at: now, facilityId, kind: 'doctor', text: present ? 'Doctor on duty' : 'Doctor away',
  });
}

/** "Counts are correct": one tap that makes the data fresh again and answers any patient report. */
export function confirmCounts(w: World, facilityId: string, now: number): World {
  return record(patch(w, facilityId, { updatedAt: now, reportedOut: {}, reports: {} }), {
    at: now, facilityId, kind: 'confirm', text: 'Counts confirmed',
  });
}

export interface JourneyInput {
  facilityId: string;
  bite: Bite;
  patients: number;
  category: 2 | 3 | null;
  etaMin: number;
}

/** "We are going here": the facility gets a heads-up and the medicine is held for 90 minutes. */
export function startJourney(w: World, input: JourneyInput, now: number): { world: World; case: Case } {
  const need = needFor(input.bite, input.patients, input.category);
  const id = `c${w.cases.length + 1}-${now.toString(36)}`;
  const c: Case = { id, ...input, need, createdAt: now, status: 'enroute' };
  const holds: Hold[] = (Object.keys(need) as Med[]).map((med) => ({
    id: `${id}-${med}`,
    caseId: id,
    facilityId: input.facilityId,
    med,
    units: need[med]!,
    expiresAt: now + HOLD_MINUTES * 60_000,
  }));
  return { world: { ...w, cases: [c, ...w.cases], holds: [...w.holds, ...holds] }, case: c };
}

export function ackCase(w: World, caseId: string): World {
  return { ...w, cases: w.cases.map((c) => (c.id === caseId && c.status === 'enroute' ? { ...c, status: 'ack' as const } : c)) };
}

/**
 * The patient arrived.
 * "treated" uses the stock, confirms the count was right, and raises the facility's reliability.
 * "turned_away" records a patient report and lowers it. One report demotes the facility; two block it.
 */
export function resolveCase(w: World, caseId: string, outcome: 'treated' | 'turned_away', now: number): World {
  const c = w.cases.find((x) => x.id === caseId);
  if (!c || c.status === 'treated' || c.status === 'turned_away') return w;
  const s = w.states[c.facilityId];
  const meds = Object.keys(c.need) as Med[];
  const base: World = {
    ...w,
    holds: w.holds.filter((h) => h.caseId !== caseId),
    cases: w.cases.map((x) => (x.id === caseId ? { ...x, status: outcome } : x)),
  };
  const who = `${c.bite === 'snake' ? 'Snake bite' : 'Dog bite'}, ${c.patients} patient${c.patients === 1 ? '' : 's'}`;

  if (outcome === 'treated') {
    const stock = { ...s.stock };
    const reportedOut = { ...s.reportedOut };
    const reports = { ...s.reports };
    for (const m of meds) {
      stock[m] = Math.max(0, stock[m] - c.need[m]!);
      delete reportedOut[m];
      delete reports[m];
    }
    const next = patch(base, c.facilityId, { stock, reportedOut, reports, verifiedAt: now, trust: { ...s.trust, ok: s.trust.ok + 1 } });
    return record(next, { at: now, facilityId: c.facilityId, kind: 'treated', text: `${who}: treated` });
  }

  const reportedOut = { ...s.reportedOut };
  const reports = { ...s.reports };
  for (const m of meds) {
    reportedOut[m] = now;
    reports[m] = (reports[m] ?? 0) + 1;
  }
  const next = patch(base, c.facilityId, { reportedOut, reports, trust: { ...s.trust, bad: s.trust.bad + 1 } });
  return record(next, { at: now, facilityId: c.facilityId, kind: 'turned_away', text: `${who}: medicine not available` });
}

/** A patient report that the medicine was not there, outside a tracked journey. */
export function reportOut(w: World, facilityId: string, med: Med, now: number): World {
  const s = w.states[facilityId];
  return patch(w, facilityId, {
    reportedOut: { ...s.reportedOut, [med]: now },
    reports: { ...s.reports, [med]: (s.reports[med] ?? 0) + 1 },
    trust: { ...s.trust, bad: s.trust.bad + 1 },
  });
}

/** Officer applies stock moves. Never moves more than the source holds, so vials are conserved. */
export function applyTransfers(w: World, moves: { from: string; to: string; vials: number }[], now: number, med: Med = 'asv'): World {
  let next = w;
  for (const m of moves) {
    const from = next.states[m.from];
    const to = next.states[m.to];
    if (!from || !to) continue;
    const vials = Math.min(m.vials, from.stock[med]);
    if (vials <= 0) continue;
    next = patch(next, m.from, { stock: { ...from.stock, [med]: from.stock[med] - vials }, updatedAt: now });
    next = patch(next, m.to, {
      stock: { ...to.stock, [med]: to.stock[med] + vials },
      expiry: { ...to.expiry, [med]: earlier(to.expiry[med], from.expiry[med]) },
      updatedAt: now,
    });
    const label = MED_LABEL[med].toLowerCase();
    next = record(next, { at: now, facilityId: m.from, kind: 'transfer', text: `${vials} ${label} sent to ${FACILITY_BY_ID[m.to]?.name ?? m.to}` });
    next = record(next, { at: now, facilityId: m.to, kind: 'transfer', text: `${vials} ${label} received from ${FACILITY_BY_ID[m.from]?.name ?? m.from}` });
  }
  return next;
}

function earlier(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}
