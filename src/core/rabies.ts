import { PEP_DAYS } from './constants';
import type { Lang } from './types';

/**
 * WHO exposure categories for a dog bite, reduced to two questions.
 * Category 2: vaccine only. Category 3: vaccine and the antibody shot (immunoglobulin).
 * (Category 1, touching or licks on intact skin, needs washing only and never reaches this flow.)
 */
export function exposureCategory(a: { skinBroken: boolean; headOrNeck: boolean }): 2 | 3 {
  return a.skinBroken || a.headOrNeck ? 3 : 2;
}

export interface Visit {
  day: number;
  date: Date;
}

/** The three visits of the one-week regimen, counted from the day of the first dose. */
export function pepSchedule(day0: Date): Visit[] {
  return PEP_DAYS.map((day) => ({
    day,
    date: new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + day, 9, 0, 0),
  }));
}

export function nextVisit(visits: Visit[], doneDays: number[]): Visit | null {
  return visits.find((v) => !doneDays.includes(v.day)) ?? null;
}

const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** A calendar file with one all-day entry per visit, so the reminder works even if the app is never opened again. */
export function toICS(visits: Visit[], lang: Lang): string {
  const stamp = `${ymd(new Date())}T000000Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BiteLine//Rabies follow-up//EN', 'CALSCALE:GREGORIAN'];
  for (const v of visits) {
    const end = new Date(v.date.getFullYear(), v.date.getMonth(), v.date.getDate() + 1);
    const summary = lang === 'ur' ? `ریبیز ویکسین کا دورہ (دن ${v.day})` : `Rabies vaccine visit (day ${v.day})`;
    const description =
      lang === 'ur'
        ? 'بائٹ لائن کھولیں اور دیکھیں کہ آج کس مرکز میں ویکسین موجود ہے۔ کورس مکمل کرنا ضروری ہے۔'
        : 'Open BiteLine to see which centre has vaccine today. The course only protects when it is complete.';
    lines.push(
      'BEGIN:VEVENT',
      `UID:biteline-pep-${ymd(v.date)}-d${v.day}@biteline`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(v.date)}`,
      `DTEND;VALUE=DATE:${ymd(end)}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${summary}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
