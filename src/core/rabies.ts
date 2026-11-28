import { PEP_DAYS } from './constants';
import type { Lang } from './types';

/**
 * What happened, in the three kinds WHO's exposure categories turn on.
 *   touch    the animal touched or licked skin that was not broken
 *   scratch  a nibble or scratch with no bleeding
 *   broken   skin broken or bleeding, or saliva on a wound, the eyes or the mouth
 */
export type Exposure = 'touch' | 'scratch' | 'broken';

/**
 * WHO exposure category.
 *   I    wash the skin; no vaccine
 *   II   wash the wound and vaccinate
 *   III  wash, vaccinate, and give the antibody shot (immunoglobulin)
 * Source: WHO rabies fact sheet. The category depends on the kind of contact, not where on the body.
 */
export function exposureCategory(exposure: Exposure): 1 | 2 | 3 {
  return exposure === 'broken' ? 3 : exposure === 'scratch' ? 2 : 1;
}

export interface Visit {
  day: number;
  date: Date;
}

/** The three visits of WHO's one-week regimen (days 0, 3 and 7), counted from the first dose. */
export function pepSchedule(day0: Date): Visit[] {
  return PEP_DAYS.map((day) => ({
    day,
    date: new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + day, 9, 0, 0),
  }));
}

export function nextVisit(visits: Visit[], doneDays: number[]): Visit | null {
  return visits.find((v) => !doneDays.includes(v.day)) ?? null;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;

/** A calendar file with one all-day entry per visit, so the reminder works even if the app is never opened again. */
export function toICS(visits: Visit[], lang: Lang): string {
  const stamp = `${ymd(new Date())}T000000Z`;
  // The description is the same for every visit, so it is chosen once.
  const description =
    lang === 'ur'
      ? 'بائٹ لائن کھولیں اور دیکھیں کہ آج کس مرکز میں ویکسین موجود ہے۔ کورس مکمل کرنا ضروری ہے۔'
      : 'Open BiteLine to see which centre has vaccine today. The course only protects when it is complete.';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BiteLine//Rabies follow-up//EN', 'CALSCALE:GREGORIAN'];
  for (const v of visits) {
    const end = new Date(v.date.getFullYear(), v.date.getMonth(), v.date.getDate() + 1);
    const summary = lang === 'ur' ? `ریبیز ویکسین کا دورہ (دن ${v.day})` : `Rabies vaccine visit (day ${v.day})`;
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

/** The visit dates as a short text, for sending by SMS or WhatsApp to whoever will remember. */
export function visitsAsText(visits: Visit[], lang: Lang): string {
  const fmt = (d: Date) => d.toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const head = lang === 'ur' ? 'ریبیز ویکسین کے باقی دورے:' : 'Rabies vaccine visits still to go:';
  const tail = lang === 'ur' ? 'کورس مکمل کرنا ضروری ہے۔' : 'The course only protects when it is complete.';
  const dayWord = lang === 'ur' ? 'دن' : 'Day';
  return [head, ...visits.map((v) => `${dayWord} ${v.day}: ${fmt(v.date)}`), tail].join('\n');
}