/** Plain-language label for a 0–100 source strength score. 0 or less means "not rated". */
export function strengthLabel(score: number) {
  if (score >= 85) return "Very strong";
  if (score >= 70) return "Strong";
  if (score >= 50) return "Moderate";
  return "Limited";
}
