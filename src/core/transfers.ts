import { AGE_BANDS_H, ASV_VIALS_PER_COURSE, EXPIRY_WARN_DAYS } from './constants';
import { dataAgeHours } from './ranking';
import type { Facility, FacilityState, Med } from './types';

export interface TransferSite {
  id: string;
  eligible: boolean;
  why?: 'no_doctor' | 'fridge' | 'private';
}

export interface Transfer {
  from: string;
  to: string;
  vials: number;
  /** Road minutes between the two sites. */
  min: number;
  reason: 'rebalance' | 'no_doctor' | 'fridge';
}

/** Courses become vials; vials that do not make up a whole course wait at the largest store. */
export function targetVials(courses: Record<string, number>, totalVials: number): Record<string, number> {
  const out: Record<string, number> = {};
  let placed = 0;
  let hub = '';
  for (const [id, c] of Object.entries(courses)) {
    if (c <= 0) continue;
    out[id] = c * ASV_VIALS_PER_COURSE;
    placed += out[id];
    if (!hub || c > courses[hub]) hub = id;
  }
  if (hub && totalVials > placed) out[hub] += totalVials - placed;
  return out;
}

/**
 * Moves that take stock from where it is to where the plan wants it.
 * Stock that cannot be given safely where it sits (no 24-hour doctor, failed fridge) moves first,
 * to the nearest site that needs it. The rest is matched nearest-first.
 */
export function suggestTransfers(
  current: Record<string, number>,
  target: Record<string, number>,
  sites: TransferSite[],
  between: (a: string, b: string) => number,
): Transfer[] {
  const siteById: Record<string, TransferSite> = Object.fromEntries(sites.map((s) => [s.id, s]));
  const ids = [...new Set([...Object.keys(current), ...Object.keys(target)])];
  const surplus: Record<string, number> = {};
  const deficit: Record<string, number> = {};
  for (const id of ids) {
    const diff = (current[id] ?? 0) - (target[id] ?? 0);
    if (diff > 0) surplus[id] = diff;
    else if (diff < 0) deficit[id] = -diff;
  }

  const moves: Transfer[] = [];
  const reasonFor = (from: string): Transfer['reason'] => {
    const why = siteById[from]?.why;
    return why === 'no_doctor' || why === 'fridge' ? why : 'rebalance';
  };
  const send = (from: string, to: string, vials: number) => {
    surplus[from] -= vials;
    deficit[to] -= vials;
    const existing = moves.find((m) => m.from === from && m.to === to);
    if (existing) existing.vials += vials;
    else moves.push({ from, to, vials, min: Math.round(between(from, to)), reason: reasonFor(from) });
  };
  const open = (pool: Record<string, number>) => Object.keys(pool).filter((id) => pool[id] > 0);

  // 1. Stock that must leave: push each lot to the nearest sites that need it.
  const mustMove = open(surplus)
    .filter((id) => siteById[id] && !siteById[id].eligible)
    .sort((a, b) => (siteById[a].why === 'fridge' ? 0 : 1) - (siteById[b].why === 'fridge' ? 0 : 1));
  for (const from of mustMove) {
    for (const to of open(deficit).sort((a, b) => between(from, a) - between(from, b))) {
      if (surplus[from] <= 0) break;
      send(from, to, Math.min(surplus[from], deficit[to]));
    }
  }

  // 2. Everything else: fill the largest gaps first, from the nearest surplus.
  for (const to of open(deficit).sort((a, b) => deficit[b] - deficit[a])) {
    for (const from of open(surplus).sort((a, b) => between(a, to) - between(b, to))) {
      if (deficit[to] <= 0) break;
      send(from, to, Math.min(surplus[from], deficit[to]));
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
const ORDER: AlertKind[] = ['fridge', 'reported_out', 'expiry', 'stale', 'stray_vials'];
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
      if (at != null && at > s.updatedAt) alerts.push({ kind: 'reported_out', facilityId: f.id, med: m, detail: Math.round((now - at) / 3_600_000) });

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
  return alerts.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
