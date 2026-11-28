import model from '../data/intake-model.json';
import { featureIndices, normalise } from './intakeFeatures';
import type { Bite } from './types';

/**
 * AI intake: reads what someone says or types and fills in the triage form.
 *
 * A small text classifier (logistic regression on character n-grams), trained by
 * scripts/train-intake.mjs. It runs on the phone with no network, and it only ever pre-fills
 * answers the person then confirms. It never gives advice and never decides where to send anyone.
 */

export interface IntakeResult {
  /** null when the model is not confident: the person then chooses with the buttons. */
  bite: Bite | null;
  /** 0 to 1, for the label chosen. */
  confidence: number;
  patients: number;
  /** For dog bites: skin broken or bleeding, a scratch without bleeding, or not said. */
  exposure: 'broken' | 'scratch' | null;
}

type Head = keyof typeof model.heads;

function score(head: Head, indices: number[]): number {
  if (indices.length === 0) return 0;
  const { b, w } = model.heads[head];
  let z = b;
  for (const k of indices) z += w[k];
  return 1 / (1 + Math.exp(-z / Math.sqrt(indices.length)));
}

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, aik: 1, do: 2, dono: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  'ایک': 1, 'دو': 2, 'دونوں': 2, 'تین': 3, 'چار': 4, 'پانچ': 5, 'چہ': 6, 'سات': 7, 'آٹہ': 8, 'اٹہ': 8, 'نو': 9, 'دس': 10,
};

/** Words for people, so "do din pehle" (two days ago) is not read as two patients. */
const PEOPLE = /^(people|persons?|kids?|children|men|women|boys|girls|farmers|workers|bach\w*|log\w*|afraad|aadm\w*|admi\w*|mazdoor\w*|larko\w*|larki\w*|munday|بچوں|بچے|لوگوں|لوگ|افراد|آدمیوں|ادمیوں|مزدوروں|لڑکوں|لڑکیوں)$/;

/** How many people were bitten, if the sentence gives a number followed by a word for people. */
export function countPatients(raw: string): number {
  const words = normalise(raw).split(' ');
  for (let i = 0; i < words.length; i++) {
    const n = /^\d{1,2}$/.test(words[i]) ? Number(words[i]) : NUMBERS[words[i]];
    if (!n || n < 1 || n > 12) continue;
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

  let exposure: IntakeResult['exposure'] = null;
  if (bite === 'dog') {
    const bleed = score('bleed', indices);
    const scratch = score('scratch', indices);
    if (Math.max(bleed, scratch) >= model.threshold) exposure = bleed > scratch ? 'broken' : 'scratch';
  }

  return { bite, confidence: top, patients: bite ? countPatients(raw) : 1, exposure };
}

/** What the model was trained on and how it did on sentences it never saw. */
export const INTAKE_MODEL = {
  trainedOn: model.trainedOn,
  heldOut: model.heldOut,
  features: model.dim,
  generatedAt: model.generatedAt,
};
