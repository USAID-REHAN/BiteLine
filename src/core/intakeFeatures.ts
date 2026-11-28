/**
 * Turns a sentence into features for the intake model, and holds the fixed word rules that read
 * how bad a bite is. Shared by the training script and the app, so both always see text the same
 * way. Plain TypeScript with no imports: Node runs it as is.
 */

export const DIM = 2048;

/** One spelling for letters that Urdu keyboards type several ways; no accents, no punctuation. */
export function normalise(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[ً-ٰٟ​-‏]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ةۃھ]/g, 'ہ')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** FNV-1a, folded into the feature space. */
function bucket(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % DIM;
}

/* ------------------------------------------------- how bad the bite is: word rules */

/**
 * A list of phrases as one pattern over normalised text. Each phrase is written as people type
 * it and normalised the same way as the sentence; a trailing * on a word matches any ending
 * ("bleed*" finds "bleeding"). Phrases match whole words only.
 */
function phrases(list: string[], flags = 'u'): RegExp {
  const alts = list.map((p) =>
    p
      .split(' ')
      .map((w) => {
        const stem = w.endsWith('*');
        const word = normalise(stem ? w.slice(0, -1) : w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return stem ? `${word}\\S*` : word;
      })
      .join(' '),
  );
  return new RegExp(`(?:^| )(?:${alts.join('|')})(?= |$)`, flags);
}

/** Bleeding that will not stop: said with a "not", but the most serious thing in the sentence. */
const STILL_BLEEDING = phrases([
  'khoon nahi ruk*', 'khoon nai ruk*', 'khoon ruk nahi*', 'khoon rukta nahi*', 'khoon band nahi*',
  'blood will not stop', 'blood won t stop', 'blood does not stop', 'blood doesn t stop', 'won t stop bleeding', 'will not stop bleeding', 'not stop bleeding',
  'خون نہیں رک*', 'خون رک نہیں', 'خون بند نہیں',
]);

/** "No blood", "skin not broken": taken out before looking for blood, and evidence of a scratch. */
const NO_BLEEDING_LIST = [
  'no blood', 'no bleeding', 'not bleeding', 'without blood', 'without bleeding', 'isn t bleeding', 'is not bleeding', 'didn t bleed', 'did not bleed',
  'not broken', 'skin not broken', 'skin is not broken', 'skin isn t broken', 'didn t break the skin', 'did not break the skin', 'skin intact', 'skin is intact', 'skin is fine',
  'khoon nahi*', 'khoon nai', 'khoon nhi', 'khoon na', 'khoon bilkul nahi*', 'khoon to nahi*', 'khun nahi*', 'khun nai', 'lahu nahi*', 'lahu nai', 'bina khoon',
  'jild nahi kati', 'jild salamat', 'khaal nahi phati', 'khaal salamat',
  'خون نہیں', 'خون نئیں', 'خون بالکل نہیں', 'بغیر خون', 'جلد سلامت', 'جلد نہیں کٹی', 'کھال نہیں پھٹی',
];
const NO_BLEEDING = phrases(NO_BLEEDING_LIST);
const NO_BLEEDING_ALL = phrases(NO_BLEEDING_LIST, 'gu');

/** Skin broken or bleeding: WHO category III. */
const BLEEDING = phrases([
  'bleed*', 'blood*', 'bloody', 'deep', 'torn', 'tore', 'ripped', 'puncture*', 'gash*', 'open wound', 'skin broken', 'skin is broken', 'broke the skin', 'broken skin', 'teeth went in', 'flesh',
  'khoon', 'khun', 'lahu', 'lahoo', 'zakhm gehra', 'gehra zakhm', 'zakham gehra', 'zakhm dunga', 'dunga zakhm', 'khaal phat*', 'jild phat*', 'jild kat*', 'chamra phat*', 'gosht', 'maas', 'daant andar', 'daant gaar*', 'daant gad*',
  'خون', 'لہو', 'زخم گہرا', 'گہرا زخم', 'کھال پھٹ*', 'جلد پھٹ*', 'جلد کٹ*', 'گوشت', 'دانت اندر', 'دانت گڑ*',
]);

/** A scratch, a graze or a nibble without bleeding: WHO category II. */
const SCRATCH = phrases([
  'scratch*', 'graze*', 'nibble*', 'nip', 'nipped', 'mark', 'marks', 'bruise*',
  'kharash*', 'kharaash*', 'kharoch*', 'kharonch*', 'nishan*', 'nishaan*', 'halka sa kaat*', 'daant lag*',
  'خراش*', 'کھرونچ*', 'نشان*', 'ہلکا سا کاٹ*', 'دانت لگ*',
]);

/** Licked or touched: on unbroken skin this is WHO category I. */
const LICK_OR_TOUCH = phrases([
  'lick*', 'touch*', 'sniff*', 'petted', 'petting',
  'chaat*', 'chat liya', 'chata', 'chati', 'chatt*', 'chatya', 'chu', 'chua', 'chuwa', 'chhu', 'chhua', 'chhuwa', 'choo', 'chhoo', 'sungh*', 'soongh*',
  'چاٹ*', 'چھوا', 'چھو لیا', 'چھوئی', 'سونگھا', 'سونگھ لیا',
]);

/** Saliva, which on a wound, the eyes or the mouth is WHO category III. */
const SALIVA = phrases(['saliva', 'spit', 'drool*', 'thook', 'laab', 'raal', 'لعاب', 'تھوک', 'رال']);
const WOUND_EYES_MOUTH = phrases([
  'eye', 'eyes', 'mouth', 'wound*', 'cut', 'lips', 'aankh*', 'ankh*', 'munh', 'mooh', 'zakhm*', 'zakham*', 'آنکھ*', 'منہ', 'زخم*', 'ہونٹ*',
]);

/** Words for biting. A sentence with one is not "only licked". */
const BIT = phrases(['kaat*', 'kat', 'kata', 'kati', 'bit', 'bite*', 'bitten', 'biting', 'attack*', 'vadd*', 'katt*', 'کاٹ*', 'وڈ*']);
const DID_NOT_BITE = phrases(
  ['kaata nahi*', 'kaata nai', 'nahi kaata', 'kata nahi*', 'did not bite', 'didn t bite', 'not bitten', 'کاٹا نہیں', 'نہیں کاٹا'],
  'gu',
);

/**
 * How bad a dog or other animal bite is, from what someone said, in WHO's three kinds of contact.
 * Fixed, readable word rules rather than a learned model. When the sentence does not say, the
 * answer is null and the person chooses: the app never fills in a severity it did not read.
 * When a sentence says two things, the more serious one wins.
 */
export function readExposure(raw: string): 'broken' | 'scratch' | 'touch' | null {
  const said = normalise(raw);
  if (!said) return null;
  if (STILL_BLEEDING.test(said)) return 'broken';
  const noBleeding = NO_BLEEDING.test(said);
  const text = said.replace(NO_BLEEDING_ALL, ' ');
  const licked = LICK_OR_TOUCH.test(text) || SALIVA.test(text);

  if (BLEEDING.test(text)) return 'broken';
  if (licked && WOUND_EYES_MOUTH.test(text)) return 'broken';
  if (SCRATCH.test(text)) return 'scratch';
  if (licked && !BIT.test(text.replace(DID_NOT_BITE, ' '))) return 'touch';
  if (noBleeding) return 'scratch';
  return null;
}

/**
 * Whole words plus overlapping 3- and 4-letter pieces. The pieces are what let the model
 * recognise "kutta", "kuttay", "kutte" and "kuta" as the same animal without a dictionary.
 */
export function featureIndices(raw: string): number[] {
  const clean = normalise(raw);
  if (!clean) return [];
  const padded = ` ${clean} `;
  const seen = new Set<number>();
  for (const word of clean.split(' ')) seen.add(bucket(`w:${word}`));
  for (let n = 3; n <= 4; n++) {
    for (let i = 0; i + n <= padded.length; i++) seen.add(bucket(`${n}:${padded.slice(i, i + n)}`));
  }
  return [...seen];
}
