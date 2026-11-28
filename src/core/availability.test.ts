import { describe, expect, it } from 'vitest';
import { availabilityProbability as p, reliability } from './availability';

describe('availabilityProbability', () => {
  it('trusts a count confirmed an hour ago', () => {
    expect(p(3, 1)).toBeGreaterThan(0.95);
  });

  it('trusts a count less as it ages', () => {
    const ages = [1, 6, 24, 48, 60, 96];
    const values = ages.map((h) => p(3, h));
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThan(values[i - 1]);
    expect(p(3, 60)).toBeLessThan(0.75);
  });

  it('trusts a deep shelf more than a nearly bare one', () => {
    expect(p(1, 30)).toBeLessThan(p(2, 30));
    expect(p(2, 30)).toBeLessThan(p(6, 30));
  });

  it('trusts a count less at a facility that uses the medicine quickly', () => {
    expect(p(3, 24, 2)).toBeLessThan(p(3, 24, 0.05));
  });

  it('stays a probability at the extremes', () => {
    for (const v of [p(1, 0), p(50, 0), p(1, 10_000, 50), p(0.2, 5)]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('learning from patients', () => {
  it('lowers a facility after patients report the medicine missing', () => {
    expect(p(3, 12, 0, { ok: 0, bad: 2 })).toBeLessThan(p(3, 12));
  });

  it('raises a facility after patients confirm being treated', () => {
    expect(p(3, 60, 0, { ok: 12, bad: 0 })).toBeGreaterThan(p(3, 60));
  });

  it('moves little on one report and more on several', () => {
    const one = p(3, 12) - p(3, 12, 0, { ok: 0, bad: 1 });
    const four = p(3, 12) - p(3, 12, 0, { ok: 0, bad: 4 });
    expect(one).toBeGreaterThan(0);
    expect(four).toBeGreaterThan(one);
  });

  it('reports reliability as the share of reports patients found true', () => {
    expect(reliability()).toBeCloseTo(0.9, 6);
    expect(reliability({ ok: 10, bad: 0 })).toBeCloseTo(0.95, 6);
    expect(reliability({ ok: 0, bad: 10 })).toBeCloseTo(0.45, 6);
  });
});
