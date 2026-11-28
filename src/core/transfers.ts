import { AGE_BANDS_H, ASV_VIALS_PER_COURSE, EXPIRY_WARN_DAYS } from './constants';
import { dataAgeHours } from './ranking';
import type { Facility, FacilityState, Med } from './types';

export interface TransferSite {
  id: string;
  eligible: boolean;
  why?: 'no_doctor' | 'fridge' | 'private';
  /** Vials the site keeps whatever the plan, such as a referral hospital's reserve. */
  keep?: number;
}

export interface Transfer {
  from: string;
  to: string;
  vials: number;
  /** Road minutes between the two sites. */
  min: number;
  reason: 'rebalance' | 'no_doctor' | 'fridge';
}

/**
 * Courses become vials. Vials short of a whole course stay where they are: moving them would be
 * a trip for less than one patient.
 */
export function targetVials(courses: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, c] of Object.entries(courses)) if (c > 0) out[id] = c * ASV_VIALS_PER_COURSE;
  return out;
}

/** Stock at each site once these moves have arrived. */
export function stockAfterMoves(current: Record<string, number>, moves: { from: string; to: string; vials: number }[]): Record<string, number> {
  const next = { ...current };
  for (const m of moves) {
    next[m.from] = (next[m.from] ?? 0) - m.vials;
    next[m.to] = (next[m.to] ?? 0) + m.vials;
  }
  return next;
}

/**
 * Moves that take stock from where it is to where the plan wants it, in a form a pharmacist can
 * sign off: few trips, whole courses, and no referral hospital emptied.
 *
 * 1. Stock that cannot be given safely where it sits (no doctor at night, failed fridge) leaves
 *    as whole lots, to the nearest site that needs it. Only these may be smaller than a course.
 * 2. Everything else moves in whole courses of 10 vials, never less than one course a trip.
 *    Each site that needs stock gets it from the nearest store that can cover its whole need,
 *    and is split between stores only when none can.
 * 3. No move takes a site below what the plan gives it, or below what it must keep (`keep`).
 */
export function suggestTransfers(
  current: Record<string, number>,
  target: Record<string, number>,
  sites: TransferSite[],
  between: (a: string, b: string) => number,
): Transfer[] {
  const C = ASV_VIALS_PER_COURSE;
  const vials: Record<string, number> = { ...current };
  const siteById: Record<string, TransferSite> = Object.fromEntries(sites.map((s) => [s.id, s]));
  const eligible = sites.filter((s) => s.eligible).map((s) => s.id);
  const moves: Transfer[] = [];

  const courses = (id: string) => Math.floor((vials[id] ?? 0) / C);
  const deficit = (id: string) => Math.floor((target[id] ?? 0) / C) - courses(id);
  const surplus = (id: string) => courses(id) - Math.max(Math.floor((target[id] ?? 0) / C), Math.ceil((siteById[id]?.keep ?? 0) / C));
  /** Nearest first; ties by id, so the same stock always gives the same moves. */
  const byDistance = (from: string) => (a: string, b: string) => between(from, a) - between(from, b) || a.localeCompare(b);

  const send = (from: string, to: string, n: number) => {
    if (n <= 0) return;
    vials[from] -= n;
    vials[to] = (vials[to] ?? 0) + n;
    const existing = moves.find((m) => m.from === from && m.to === to);
    if (existing) existing.vials += n;
    else {
      const why = siteById[from]?.why;
      moves.push({ from, to, vials: n, min: Math.round(between(from, to)), reason: why === 'no_doctor' || why === 'fridge' ? why : 'rebalance' });
    }
  };

  // 1. Stock that must leave. A failed fridge first: that medicine is at the most risk.
  const mustMove = sites
    .filter((s) => !s.eligible && (vials[s.id] ?? 0) > 0)
    .sort((a, b) => (a.why === 'fridge' ? 0 : 1) - (b.why === 'fridge' ? 0 : 1) || a.id.localeCompare(b.id));
  for (const s of mustMove) {
    while (vials[s.id] > 0 && eligible.length > 0) {
      const needing = eligible.filter((id) => deficit(id) > 0).sort(byDistance(s.id));
      const to = needing[0] ?? [...eligible].sort(byDistance(s.id))[0];
      let n = needing[0] ? Math.min(vials[s.id], deficit(to) * C) : vials[s.id];
      // Never leave a stray lot behind for a second trip.
      if (vials[s.id] - n < C) n = vials[s.id];
      send(s.id, to, n);
    }
  }

  // 2. Rebalance in whole courses. Sites with no course at all come first, so if stray vials leave
  //    the region a course short of the plan, a site that already has some antivenom goes short,
  //    never one that has none. Then the largest gaps first.
  const empty = (id: string) => (courses(id) === 0 ? 0 : 1);
  const gaps = eligible.filter((id) => deficit(id) > 0).sort((a, b) => empty(a) - empty(b) || deficit(b) - deficit(a) || a.localeCompare(b));
  for (const to of gaps) {
    while (deficit(to) > 0) {
      const stores = eligible.filter((id) => id !== to && surplus(id) > 0).sort(byDistance(to));
      if (stores.length === 0) break;
      const from = stores.find((id) => surplus(id) >= deficit(to)) ?? stores[0];
      send(from, to, Math.min(surplus(from), deficit(to)) * C);
    }
  }

  return moves.filter((m) => m.vials > 0);
}

export type AlertKind = 'fridge' | 'reported_out' | 'expiry' | 'stale' | 'stray_vials';

export interface Alert {
  kind: AlertKind;
  facilityId: string;
  med?: Med;
  /** fridge: vials at risk. expiry: days left. stale: hours since update. stray_vials: vials. */
  detail: number;
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
const ORDER: AlertKind[] = ['fridge', 'reported_out', 'expiry', 'stale', 'stray_vials'];
/** Position of each alert kind in ORDER, looked up once instead of searched on every comparison. */
const ORDER_RANK = Object.fromEntries(ORDER.map((k, i) => [k, i])) as Record<AlertKind, number>;
const MEDS: Med[] = ['asv', 'arv', 'rig'];

/** Things a district officer should act on today. */
export function buildAlerts(facilities: Facility[], states: Record<string, FacilityState>, now: number): Alert[] {
  const alerts: Alert[] = [];
  for (const f of facilities) {
    const s = states[f.id];
    if (!s) continue;
    const total = MEDS.reduce((sum, m) => sum + s.stock[m], 0);

    if (!s.fridgeOk && total > 0) alerts.push({ kind: 'fridge', facilityId: f.id, detail: total });

    for (const m of MEDS) {
      const at = s.reportedOut[m];
      if (at != null && at > s.updatedAt) alerts.push({ kind: 'reported_out', facilityId: f.id, med: m, detail: Math.round((now - at) / HOUR) });

      const expiry = s.expiry[m];
      if (s.stock[m] > 0 && expiry) {
        const days = Math.ceil((Date.parse(expiry) - now) / DAY);
        if (days <= EXPIRY_WARN_DAYS) alerts.push({ kind: 'expiry', facilityId: f.id, med: m, detail: days });
      }
    }

    const age = dataAgeHours(s, now);
    if (age > AGE_BANDS_H[2] && total > 0) alerts.push({ kind: 'stale', facilityId: f.id, detail: Math.round(age) });

    if (s.stock.asv > 0 && s.stock.asv < ASV_VIALS_PER_COURSE) alerts.push({ kind: 'stray_vials', facilityId: f.id, med: 'asv', detail: s.stock.asv });
  }
  return alerts.sort((a, b) => ORDER_RANK[a.kind] - ORDER_RANK[b.kind]);
}
