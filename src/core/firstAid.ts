import type { Bite } from './types';

/**
 * Fixed first-aid text. Nothing here is generated, and nothing tells a person to
 * treat themselves with a medicine: the only goal is to stop harmful home remedies
 * and get the patient to a facility that can treat them.
 *
 * Must be reviewed by clinicians before any pilot.
 */
export interface Step {
  en: string;
  ur: string;
}

export const FIRST_AID: Record<Bite, { do: Step[]; dont: Step[]; source: string }> = {
  snake: {
    do: [
      { en: 'Stay calm. Lay the person down and keep them still.', ur: 'پرسکون رہیں۔ مریض کو لٹا دیں اور ہلنے جلنے نہ دیں۔' },
      { en: 'Keep the bitten arm or leg straight and still, as you would a broken bone.', ur: 'کاٹے ہوئے بازو یا ٹانگ کو سیدھا اور ساکن رکھیں، جیسے ٹوٹی ہڈی کو رکھتے ہیں۔' },
      { en: 'Take off rings, watches and tight clothing near the bite.', ur: 'کاٹنے کی جگہ کے قریب سے انگوٹھی، گھڑی اور تنگ کپڑے اتار دیں۔' },
      { en: 'Go to the hospital now. Carry the person or use a vehicle. Do not let them walk.', ur: 'فوراً ہسپتال جائیں۔ مریض کو اٹھا کر یا گاڑی میں لے جائیں، پیدل نہ چلائیں۔' },
      { en: 'Remember the time of the bite and tell the doctor.', ur: 'کاٹنے کا وقت یاد رکھیں اور ڈاکٹر کو بتائیں۔' },
    ],
    dont: [
      { en: 'Do not cut or suck the wound.', ur: 'زخم کو نہ کاٹیں اور نہ چوسیں۔' },
      { en: 'Do not tie a tight band or rope above the bite.', ur: 'کاٹنے کی جگہ کے اوپر رسی یا کپڑا کس کر نہ باندھیں۔' },
      { en: 'Do not put ice, herbs, oil or any paste on the wound.', ur: 'زخم پر برف، جڑی بوٹی، تیل یا کوئی لیپ نہ لگائیں۔' },
      { en: 'Do not lose time on home or traditional remedies. Reach the hospital first.', ur: 'دیسی علاج یا دم درود میں وقت ضائع نہ کریں۔ پہلے ہسپتال پہنچیں۔' },
      { en: 'Do not try to catch or kill the snake.', ur: 'سانپ کو پکڑنے یا مارنے کی کوشش نہ کریں۔' },
    ],
    source: 'WHO, Guidelines for the management of snakebites, 2nd edition (2016)',
  },
  dog: {
    do: [
      { en: 'Wash the wound now with soap and running water for 15 minutes.', ur: 'زخم کو فوراً صابن اور بہتے پانی سے 15 منٹ تک دھوئیں۔' },
      { en: 'After washing, apply an antiseptic such as povidone-iodine if you have it.', ur: 'دھونے کے بعد اگر موجود ہو تو پائیوڈین جیسی جراثیم کش دوا لگائیں۔' },
      { en: 'Cover the wound loosely. Do not bandage it tightly.', ur: 'زخم کو ڈھیلا ڈھانپیں۔ کس کر پٹی نہ باندھیں۔' },
      { en: 'Reach a rabies treatment centre today, even if the wound looks small.', ur: 'آج ہی ریبیز کے علاج کے مرکز پہنچیں، چاہے زخم چھوٹا ہی لگے۔' },
      { en: 'Finish all three visits: today, day 3 and day 7.', ur: 'تینوں دورے پورے کریں: آج، تیسرے دن اور ساتویں دن۔' },
    ],
    dont: [
      { en: 'Do not put chilli, oil, lime or soil on the wound.', ur: 'زخم پر مرچ، تیل، چونا یا مٹی نہ لگائیں۔' },
      { en: 'Do not wait at home to see whether the dog falls ill.', ur: 'گھر بیٹھ کر یہ انتظار نہ کریں کہ کتا بیمار ہوتا ہے یا نہیں۔' },
      { en: 'Do not stop after the first visit. The course only protects when it is complete.', ur: 'پہلے دورے کے بعد علاج نہ چھوڑیں۔ کورس مکمل ہونے پر ہی حفاظت ہوتی ہے۔' },
    ],
    source: 'WHO, Rabies vaccines: WHO position paper (April 2018)',
  },
};
