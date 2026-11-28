import { describe, expect, it } from 'vitest';
import { FIRST_AID, NO_VACCINE_NEEDED } from './firstAid';
import { exposureCategory, nextVisit, pepSchedule, toICS, visitsAsText } from './rabies';

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('exposureCategory (WHO)', () => {
  it('is category 1 when the animal only touched or licked unbroken skin', () => {
    expect(exposureCategory('touch')).toBe(1);
  });
  it('is category 2 for a nibble or scratch without bleeding', () => {
    expect(exposureCategory('scratch')).toBe(2);
  });
  it('is category 3 when the skin is broken or bleeding', () => {
    expect(exposureCategory('broken')).toBe(3);
  });
});

describe('visitsAsText', () => {
  it('lists each remaining visit on its own line, for an SMS', () => {
    const text = visitsAsText(pepSchedule(new Date(2026, 10, 28)).slice(1), 'en');
    expect(text.split('\n')).toHaveLength(4);
    expect(text).toContain('Day 3');
    expect(text).toContain('Day 7');
  });
});

describe('category 1 advice', () => {
  it('is bilingual and says no vaccine is needed', () => {
    expect(NO_VACCINE_NEEDED.some((s) => /no vaccine/i.test(s.en))).toBe(true);
    for (const s of NO_VACCINE_NEEDED) expect(s.ur).toMatch(/[\u0600-\u06FF]/);
  });
});

describe('pepSchedule', () => {
  it('sets visits on day 0, day 3 and day 7', () => {
    const visits = pepSchedule(new Date(2026, 10, 28, 15, 30));
    expect(visits.map((v) => v.day)).toEqual([0, 3, 7]);
    expect(visits.map((v) => day(v.date))).toEqual(['2026-11-28', '2026-12-01', '2026-12-05']);
  });
});

describe('nextVisit', () => {
  const visits = pepSchedule(new Date(2026, 10, 28));
  it('points to the first visit not yet done', () => {
    expect(nextVisit(visits, [0])?.day).toBe(3);
    expect(nextVisit(visits, [0, 3])?.day).toBe(7);
  });
  it('is empty once the course is complete', () => {
    expect(nextVisit(visits, [0, 3, 7])).toBeNull();
  });
});

describe('toICS', () => {
  it('creates one all-day calendar entry per remaining visit', () => {
    const ics = toICS(pepSchedule(new Date(2026, 10, 28)).slice(1), 'en');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261201');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261205');
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  });
});

describe('first-aid copy', () => {
  const all = (['snake', 'dog'] as const).flatMap((b) => [...FIRST_AID[b].do, ...FIRST_AID[b].dont]);

  it('has Urdu and English for every step', () => {
    for (const step of all) {
      expect(step.en.length).toBeGreaterThan(10);
      expect(step.ur).toMatch(/[؀-ۿ]/);
    }
  });
  it('never says "booster" and never tells anyone to take or inject a medicine themselves', () => {
    for (const step of all) {
      expect(step.en.toLowerCase()).not.toMatch(/booster|inject yourself|take (a |an )?(tablet|pill|antibiotic|painkiller)/);
    }
  });
  it('cites a source for each bite type', () => {
    expect(FIRST_AID.snake.source).toMatch(/WHO/);
    expect(FIRST_AID.dog.source).toMatch(/WHO/);
  });
});
