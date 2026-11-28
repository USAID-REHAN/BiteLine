/**
 * Features for the availability model, shared by the training script and the app.
 * Plain TypeScript with no imports: Node runs it as is.
 *
 *   depth      reported stock divided by what this patient needs
 *   days       days since anyone confirmed the count
 *   usePerDay  how many patients' worth the facility usually uses in a day
 */
export function availabilityFeatures(depth: number, days: number, usePerDay: number): number[] {
  const d = Math.min(Math.max(depth, 1), 8);
  const t = Math.max(days, 0);
  return [
    1,
    Math.log(d),
    // Risk grows quickly in the first hours after a count and then levels off.
    Math.log(t + 0.02),
    // Share of the reported stock expected to have been used since the count.
    Math.min((usePerDay * t) / d, 3),
  ];
}
