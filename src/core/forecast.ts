import { mulberry32 } from './simulate';
import type { FacilityKind, Med } from './types';

/**
 * AI forecast: when will each facility run out?
 *
 * Exponential smoothing over a facility's recent daily use gives its current rate of use;
 * stock divided by that rate gives days left, with a range from how much the use varies.
 * It warns; a person decides what to move.
 *
 * DEMO NOTE: there is no real usage history yet, so usageHistory() generates a plausible one
 * for each facility (busier facility types use more, weekends are quieter). The forecasting
 * code itself is real and would run unchanged on logged stock changes.
 */

const HISTORY_DAYS = 30;

/** Typical vials used a day by facility type, in the demo's generated history. */
const TYPICAL_USE: Record<Med, Record<FacilityKind, number>> = {
  arv: { teaching: 9, dhq: 7, thq: 3, rhc: 0.5, cantonment: 3, private: 0.3 },
  rig: { teaching: 1.2, dhq: 0.9, thq: 0.3, rhc: 0, cantonment: 0, private: 0 },
  asv: { teaching: 0.25, dhq: 0.2, thq: 0.15, rhc: 0, cantonment: 0, private: 0 },
};

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function poisson(rng: () => number, lambda: number): number {
  if (lambda <= 0) return 0;
  const limit = Math.exp(-Math.min(lambda, 30));
  let k = 0;
  let p = rng();
  while (p > limit) {
    k++;
    p *= rng();
  }
  return k;
}

/** Units used on each of the last 30 days, oldest first. Generated, and the same every time. */
export function usageHistory(facilityId: string, kind: FacilityKind, med: Med): number[] {
  const rng = mulberry32(hashId(`${facilityId}:${med}`));
  const base = TYPICAL_USE[med][kind] * (0.7 + rng() * 0.6);
  const trend = 0.85 + rng() * 0.4; // some facilities are getting busier, some quieter
  return Array.from({ length: HISTORY_DAYS }, (_, day) => {
    const weekend = day % 7 >= 5 ? 0.75 : 1;
    const drift = 1 + ((trend - 1) * day) / HISTORY_DAYS;
    return poisson(rng, base * weekend * drift);
  });
}

/** Recent daily use, weighting the latest days most (exponential smoothing). */
export function smoothedDailyUse(history: number[], alpha = 0.25): number {
  if (history.length === 0) return 0;
  let level = history[0];
  for (let i = 1; i < history.length; i++) level = alpha * history[i] + (1 - alpha) * level;
  return level;
}

export interface StockoutForecast {
  /** Smoothed units used a day. */
  perDay: number;
  /** Days until the stock is expected to run out. */
  days: number;
  /** Sooner and later bounds, from how much daily use varies. */
  low: number;
  high: number;
}

/** null when the facility barely uses the medicine: there is nothing to forecast. */
export function forecastStockout(stock: number, history: number[]): StockoutForecast | null {
  const perDay = smoothedDailyUse(history);
  if (perDay < 0.05) return null;
  if (stock <= 0) return { perDay, days: 0, low: 0, high: 0 };

  const recent = history.slice(-14);
  const mean = recent.reduce((a, b) => a + b, 0) / Math.max(recent.length, 1);
  const variance = recent.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(recent.length - 1, 1);
  // Uncertainty in the rate itself: about one standard error either way.
  const spread = Math.sqrt(variance / Math.max(recent.length, 1));
  const fast = perDay + spread;
  const slow = Math.max(perDay - spread, perDay * 0.4);
  return { perDay, days: stock / perDay, low: stock / fast, high: stock / slow };
}
