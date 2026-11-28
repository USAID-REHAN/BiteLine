import type { Bite } from './types';

/**
 * Fixed first-aid text. Nothing here is generated, and nothing tells a person to treat
 * themselves with a medicine: the only goal is to stop harmful home remedies and get the
 * patient to a facility that can treat them.
 *
 * Checked on 28 Nov 2026 against WHO's snakebite health-topic page and rabies fact sheet.
 * The "do not" list for snakebite follows WHO's regional guidelines (2016). Clinicians must
 * still review every line before any pilot.
 */
export interface Step {
  en: string;
  ur: string;
}

export const FIRST_AID: Record<Bite, { do: Step[]; dont: Step[]; source: string }> = {
  snake: {
    do: [
      { en: 'Move away from the snake. Do not try to catch or kill it.', ur: 'سانپ سے دور ہٹ جائیں۔ اسے پکڑنے یا مارنے کی کوشش نہ کریں۔' },
      { en: 'Keep the person calm and still. Most snakebites do not kill quickly.', ur: 'مریض کو تسلی دیں اور ہلنے جلنے نہ دیں۔ زیادہ تر صورتوں میں سانپ کا کاٹا فوراً جان لیوا نہیں ہوتا۔' },
      { en: 'Take off rings, watches and anything tight near the bite.', ur: 'کاٹنے کی جگہ کے قریب سے انگوٹھی، گھڑی اور ہر تنگ چیز اتار دیں۔' },
      { en: 'Keep the bitten arm or leg still, as you would a broken bone. Carry the person; do not let them walk.', ur: 'کاٹے ہوئے بازو یا ٹانگ کو ٹوٹی ہڈی کی طرح ساکن رکھیں۔ مریض کو اٹھا کر لے جائیں، پیدل نہ چلائیں۔' },
      { en: 'Go to the hospital now. Remember the time of the bite and tell the doctor.', ur: 'فوراً ہسپتال جائیں۔ کاٹنے کا وقت یاد رکھیں اور ڈاکٹر کو بتائیں۔' },
      { en: 'If the person vomits, lay them on their left side.', ur: 'اگر مریض کو الٹی آئے تو اسے بائیں کروٹ لٹا دیں۔' },
    ],
    dont: [
      { en: 'Do not cut or suck the wound.', ur: 'زخم کو نہ کاٹیں اور نہ چوسیں۔' },
      { en: 'Do not tie a tight band or rope above the bite.', ur: 'کاٹنے کی جگہ کے اوپر رسی یا کپڑا کس کر نہ باندھیں۔' },
      { en: 'Do not put ice, herbs, oil or any paste on the wound.', ur: 'زخم پر برف، جڑی بوٹی، تیل یا کوئی لیپ نہ لگائیں۔' },
      { en: 'Do not lose time on home or traditional remedies. Reach the hospital first.', ur: 'دیسی علاج یا دم درود میں وقت ضائع نہ کریں۔ پہلے ہسپتال پہنچیں۔' },
    ],
    source: 'WHO, snakebite first-aid advice; WHO, Guidelines for the management of snakebites, 2nd edition (2016)',
  },
  dog: {
    do: [
      { en: 'Wash the wound now with soap and running water for at least 15 minutes.', ur: 'زخم کو فوراً صابن اور بہتے پانی سے کم از کم 15 منٹ تک دھوئیں۔' },
      { en: 'Cover the wound loosely. Do not bandage it tightly.', ur: 'زخم کو ڈھیلا ڈھانپیں۔ کس کر پٹی نہ باندھیں۔' },
      { en: 'Reach a rabies treatment centre today, even if the wound looks small.', ur: 'آج ہی ریبیز کے علاج کے مرکز پہنچیں، چاہے زخم چھوٹا ہی لگے۔' },
      { en: 'Finish all three visits: today, day 3 and day 7.', ur: 'تینوں دورے پورے کریں: آج، تیسرے دن اور ساتویں دن۔' },
    ],
    dont: [
      { en: 'Do not put chilli, oil, lime or soil on the wound.', ur: 'زخم پر مرچ، تیل، چونا یا مٹی نہ لگائیں۔' },
      { en: 'Do not wait at home to see whether the animal falls ill.', ur: 'گھر بیٹھ کر یہ انتظار نہ کریں کہ جانور بیمار ہوتا ہے یا نہیں۔' },
      { en: 'Do not stop after the first visit. The course only protects when it is complete.', ur: 'پہلے دورے کے بعد علاج نہ چھوڑیں۔ کورس مکمل ہونے پر ہی حفاظت ہوتی ہے۔' },
    ],
    source: 'WHO, Rabies fact sheet (2026) and post-exposure prophylaxis recommendations',
  },
};

/** For contact that did not break the skin (WHO category I): wash, and no vaccine is needed. */
export const NO_VACCINE_NEEDED: Step[] = [
  { en: 'Wash the skin well with soap and running water.', ur: 'جلد کو صابن اور بہتے پانی سے اچھی طرح دھوئیں۔' },
  { en: 'If the skin was not broken, WHO says no vaccine is needed.', ur: 'اگر جلد نہیں کٹی تو عالمی ادارہ صحت کے مطابق ویکسین کی ضرورت نہیں۔' },
  { en: 'If you are not sure the skin is unbroken, treat it as a scratch and see a doctor today.', ur: 'اگر یقین نہ ہو کہ جلد سلامت ہے تو اسے خراش سمجھیں اور آج ہی ڈاکٹر کو دکھائیں۔' },
];
