import model from '../data/intake-model.json';
import { featureIndices, normalise, readExposure } from './intakeFeatures';
import type { Bite } from './types';

export { readExposure };

/**
 * AI intake: reads what someone says or types and fills in the triage form.
 *
 * Which kind of bite it is comes from a small text classifier (logistic regression on character
 * n-grams), trained by scripts/train-intake.mjs. How bad the bite is and how many people were
 * bitten come from fixed word rules, so the app never claims to have read something it did not.
 * It all runs on the phone with no network, and it only ever pre-fills answers the person then
 * confirms. It never gives advice and never decides where to send anyone.
 */

export interface IntakeResult {
  /**
   * null when the model is not confident: the person then chooses with the buttons.
   * 'dog' means a dog or any other mammal (cat, monkey, jackal, fox, mongoose, bat): all rabies exposures.
   */
  bite: Bite | null;
  /** 0 to 1, for the label chosen. */
  confidence: number;
  /** The number of people the sentence names, or 1 when it names none. Never capped to fit a form. */
  patients: number;
  /**
   * Dog and other animal bites only, in WHO's three kinds of contact: skin broken or bleeding,
   * a scratch without bleeding, or only licked or touched. null when the sentence does not say.
   */
  exposure: 'broken' | 'scratch' | 'touch' | null;
}

type Head = keyof typeof model.heads;

function score(head: Head, indices: number[]): number {
  if (indices.length === 0) return 0;
  const { b, w } = model.heads[head];
  let z = b;
  for (const k of indices) z += w[k];
  return 1 / (1 + Math.exp(-z / Math.sqrt(indices.length)));
}

/** Number words, in the normalised spelling the sentence is compared in. */
const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, fifty: 50, hundred: 100,
  ek: 1, aik: 1, do: 2, dono: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, pandrah: 15, bees: 20, pachas: 50, sau: 100,
  [normalise('ایک')]: 1, [normalise('دو')]: 2, [normalise('دونوں')]: 2, [normalise('تین')]: 3, [normalise('چار')]: 4, [normalise('پانچ')]: 5,
  [normalise('چھ')]: 6, [normalise('سات')]: 7, [normalise('آٹھ')]: 8, [normalise('نو')]: 9, [normalise('دس')]: 10,
  [normalise('گیارہ')]: 11, [normalise('بارہ')]: 12, [normalise('پندرہ')]: 15, [normalise('بیس')]: 20, [normalise('پچاس')]: 50, [normalise('سو')]: 100,
};

/** Above this a number is not a count of people (a phone number, a year). */
const MAX_PATIENTS = 999;

/** Words for people, so "do din pehle" (two days ago) is not read as two patients. */
const PEOPLE = /^(people|persons?|kids?|children|men|women|boys|girls|farmers|workers|bach\w*|log\w*|afraad|aadm\w*|admi\w*|mazdoor\w*|larko\w*|larki\w*|munday|بچوں|بچے|لوگوں|لوگ|افراد|آدمیوں|ادمیوں|مزدوروں|لڑکوں|لڑکیوں)$/;

/**
 * How many people were bitten, if the sentence gives a number followed by a word for people.
 * The real number is returned, however large: a form that stops at 12 must say so, not hide it.
 */
export function countPatients(raw: string): number {
  const words = normalise(raw).split(' ');
  for (let i = 0; i < words.length; i++) {
    const n = /^\d{1,3}$/.test(words[i]) ? Number(words[i]) : NUMBERS[words[i]];
    if (!n || n < 1 || n > MAX_PATIENTS) continue;
    if (words.slice(i + 1, i + 3).some((w) => PEOPLE.test(w))) return n;
  }
  return 1;
}

export function understand(raw: string): IntakeResult {
  const indices = featureIndices(raw);
  const snake = score('snake', indices);
  const dog = score('dog', indices);
  const top = Math.max(snake, dog);
  const bite: Bite | null = top < model.threshold ? null : snake > dog ? 'snake' : 'dog';

  return {
    bite,
    confidence: top,
    patients: bite ? countPatients(raw) : 1,
    exposure: bite === 'dog' ? readExposure(raw) : null,
  };
}

/** What the model was trained on and how it did on sentences it never saw. */
export const INTAKE_MODEL = {
  trainedOn: model.trainedOn,
  heldOut: model.heldOut,
  features: model.dim,
  generatedAt: model.generatedAt,
};
