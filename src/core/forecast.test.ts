import { describe, expect, it } from 'vitest';
import { forecastStockout, smoothedDailyUse, usageHistory } from './forecast';

const flat = (perDay: number, days = 30) => Array.from({ length: days }, () => perDay);

describe('smoothedDailyUse', () => {
  it('returns the rate when use is steady', () => {
    expect(smoothedDailyUse(flat(5))).toBeCloseTo(5, 6);
  });
  it('leans toward recent days when use is rising', () => {
    const rising = [...flat(2, 20), ...flat(8, 10)];
    const average = rising.reduce((a, b) => a + b, 0) / rising.length;
    expect(smoothedDailyUse(rising)).toBeGreaterThan(average);
    expect(smoothedDailyUse(rising)).toBeLessThanOrEqual(8);
  });
  it('is zero with no history', () => {
    expect(smoothedDailyUse([])).toBe(0);
  });
});

describe('forecastStockout', () => {
  it('divides stock by the rate of use', () => {
    const f = forecastStockout(50, flat(5))!;
    expect(f.days).toBeCloseTo(10, 6);
    expect(f.low).toBeLessThanOrEqual(f.days);
    expect(f.high).toBeGreaterThanOrEqual(f.days);
  });
  it('warns sooner when use is rising than when it is steady', () => {
    const steady = forecastStockout(60, flat(4))!;
    const rising = forecastStockout(60, [...flat(4, 20), ...flat(9, 10)])!;
    expect(rising.days).toBeLessThan(steady.days);
  });
  it('gives a wider range when daily use is erratic', () => {
    const calm = forecastStockout(60, flat(5))!;
    const erratic = forecastStockout(60, Array.from({ length: 30 }, (_, i) => (i % 2 ? 9 : 1)))!;
    expect(erratic.high - erratic.low).toBeGreaterThan(calm.high - calm.low);
  });
  it('says nothing for a medicine the facility hardly uses', () => {
    expect(forecastStockout(50, flat(0))).toBeNull();
  });
  it('reports zero days when the shelf is already empty', () => {
    expect(forecastStockout(0, flat(5))).toMatchObject({ days: 0, low: 0, high: 0 });
  });
});

describe('usageHistory (generated demo history)', () => {
  it('is the same every time for the same facility and medicine', () => {
    expect(usageHistory('hfh', 'teaching', 'arv')).toEqual(usageHistory('hfh', 'teaching', 'arv'));
  });
  it('covers 30 days of whole, non-negative counts', () => {
    const h = usageHistory('thq_gk', 'thq', 'arv');
    expect(h).toHaveLength(30);
    for (const v of h) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });
  it('makes a teaching hospital busier than a rural health centre', () => {
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    expect(sum(usageHistory('hfh', 'teaching', 'arv'))).toBeGreaterThan(sum(usageHistory('rhc_mandra', 'rhc', 'arv')) * 3);
  });
});
