/**
 * Turns a sentence into features for the intake model. Shared by the training script and the
 * app, so both always see text the same way. Plain TypeScript with no imports: Node runs it as is.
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
