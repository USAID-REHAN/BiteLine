// Trains the availability model: given a facility's last reported stock, how old that report is,
// and how fast the facility uses the medicine, how likely is it that the medicine is really
// there when a patient arrives?
//
//   node scripts/train-availability.mjs
//
// There is no real history yet, so the model is fitted to simulated stock histories: patients
// use the medicine at the facility's usual rate, and now and then stock leaves unrecorded
// (a transfer, an expired batch, a miscount). The simulation's rates are assumptions, written
// below. In a pilot the same script would be pointed at logged patient confirmations instead.
//
// Output: src/data/availability-model.json (four numbers and how well they fit).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { availabilityFeatures as features } from '../src/core/availabilityFeatures.ts';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'availability-model.json');

let seed = 7;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const poisson = (lambda) => {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rnd();
  while (p > limit) {
    k++;
    p *= rnd();
  }
  return k;
};

// Assumptions of the simulated world.
const UNRECORDED_EVENTS_PER_DAY = 0.3; // stock leaving without a report: transfer out, expiry, miscount
const MAX_DAYS = 5;

function episode() {
  const depth = 1 + Math.floor(rnd() * 8); // reported stock, in "patients' worth"
  const days = rnd() * MAX_DAYS;
  const usePerDay = Math.exp(-4.5 + rnd() * 6); // 0.01 to 4.5 patients' worth a day
  let stock = depth - poisson(usePerDay * days);
  for (let k = poisson(UNRECORDED_EVENTS_PER_DAY * days); k > 0 && stock > 0; k--) stock = Math.floor(stock * rnd() * 0.7);
  return { x: features(depth, days, usePerDay), y: stock >= 1 ? 1 : 0 };
}

const train = Array.from({ length: 60000 }, episode);
const test = Array.from({ length: 20000 }, episode);

const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const dot = (w, x) => w[0] * x[0] + w[1] * x[1] + w[2] * x[2] + w[3] * x[3];

const w = [0, 0, 0, 0];
for (let epoch = 0; epoch < 400; epoch++) {
  const grad = [0, 0, 0, 0];
  for (const { x, y } of train) {
    const g = sigmoid(dot(w, x)) - y;
    for (let i = 0; i < 4; i++) grad[i] += g * x[i];
  }
  for (let i = 0; i < 4; i++) w[i] -= (0.5 * grad[i]) / train.length;
}

let brier = 0;
let right = 0;
for (const { x, y } of test) {
  const p = sigmoid(dot(w, x));
  brier += (p - y) ** 2;
  if (p >= 0.5 === (y === 1)) right++;
}

if (!(w[1] > 0 && w[2] < 0 && w[3] < 0)) throw new Error(`Unexpected signs: ${w}. Deeper stock must help; age and use must hurt.`);

const model = {
  weights: w.map((v) => Number(v.toFixed(4))),
  featureNames: ['bias', 'ln(stock depth)', 'ln(days since report)', 'expected use since report / depth'],
  trainedOn: train.length,
  testedOn: test.length,
  accuracy: Number((right / test.length).toFixed(3)),
  brier: Number((brier / test.length).toFixed(4)),
  assumptions: { unrecordedEventsPerDay: UNRECORDED_EVENTS_PER_DAY, maxDays: MAX_DAYS },
  source: 'simulated stock histories',
  generatedAt: new Date().toISOString().slice(0, 10),
};
writeFileSync(OUT, JSON.stringify(model, null, 1));

const p = (depth, hours, use = 0.1) => sigmoid(dot(model.weights, features(depth, hours / 24, use))).toFixed(2);
console.log(`weights ${model.weights.join(', ')}`);
console.log(`accuracy ${model.accuracy}, Brier ${model.brier} on ${test.length} unseen histories`);
console.log(`P(in stock): depth 3 at 1 h ${p(3, 1)}, 24 h ${p(3, 24)}, 60 h ${p(3, 60)}, 96 h ${p(3, 96)}; depth 1 at 1 h ${p(1, 1)}, 60 h ${p(1, 60)}; depth 3, busy (2/day) at 24 h ${p(3, 24, 2)}`);
console.log(`Wrote ${OUT}`);
