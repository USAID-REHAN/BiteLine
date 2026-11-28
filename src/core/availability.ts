import model from '../data/availability-model.json';
import { availabilityFeatures } from './availabilityFeatures';

/**
 * AI availability model: how likely is the medicine to really be there on arrival?
 *
 * Two parts, both learned rather than hand-set:
 *  1. A logistic model fitted by scripts/train-availability.mjs. It knows that a count gets
 *     less trustworthy as it ages, faster at busy facilities and when the shelf is nearly bare.
 *  2. A reliability score for each facility that updates every time a patient confirms being
 *     treated there, or reports that the medicine was missing.
 *
 * It feeds the ranking; it does not replace it. The ranking rule and its hard limits (no stock,
 * no doctor, failed fridge) stay fixed and explainable.
 */

/** A facility's record with patients: confirmations against contradictions. */
export interface Trust {
  ok: number;
  bad: number;
}

/** Before any patient has spoken, a facility is assumed right about 9 times in 10. */
const PRIOR: Trust = { ok: 9, bad: 1 };

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const logit = (p: number) => Math.log(p / (1 - p));

/** Share of this facility's reports that patients found to be true, with the prior blended in. */
export function reliability(trust: Trust = { ok: 0, bad: 0 }): number {
  return (trust.ok + PRIOR.ok) / (trust.ok + trust.bad + PRIOR.ok + PRIOR.bad);
}

/** The prior's log-odds never change, so they are worked out once rather than on every ranking. */
const PRIOR_LOGIT = logit(reliability());

/**
 * Probability the medicine is in stock.
 * @param depth      stock on the shelf divided by what this patient needs
 * @param ageHours   hours since staff or a treated patient last confirmed the count
 * @param usePerDay  patients' worth of this medicine the facility usually uses in a day
 * @param trust      this facility's record with patients
 */
export function availabilityProbability(depth: number, ageHours: number, usePerDay = 0, trust?: Trust): number {
  const x = availabilityFeatures(depth, ageHours / 24, usePerDay);
  const z = model.weights.reduce((sum, w, i) => sum + w * x[i], 0);
  const shift = logit(reliability(trust)) - PRIOR_LOGIT;
  return Math.min(0.99, Math.max(0.01, sigmoid(z + shift)));
}

/** What the model is, for the screen that explains where AI is used. */
export const AVAILABILITY_MODEL = {
  weights: model.weights,
  featureNames: model.featureNames,
  trainedOn: model.trainedOn,
  testedOn: model.testedOn,
  accuracy: model.accuracy,
  brier: model.brier,
  source: model.source,
  generatedAt: model.generatedAt,
};