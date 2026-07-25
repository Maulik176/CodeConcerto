/**
 * The maintainability index, kept in its own dependency-free module so both the
 * Babel-backed analyzer and the browser-side heuristic parser can score a program
 * the same way without either one pulling the other's dependencies along.
 */

/**
 * Maintainability index on the standard 0–100 scale (higher is better).
 *
 * This is the classic Halstead/McCabe index — 171 − 5.2·ln(V) − 0.23·G − 16.2·ln(LOC),
 * plus the comment term, normalised by 171 — with Halstead volume approximated from code
 * size, since neither pass builds a full operator/operand table. Deep nesting is not part
 * of the original formula, so it is applied as an explicit penalty rather than being
 * smuggled into the constants.
 */
export function maintainabilityScore(input: {
  codeLines: number;
  commentLines: number;
  cyclomatic: number;
  maxDepth: number;
}) {
  const loc = Math.max(1, input.codeLines);
  const volume = Math.max(2, loc * 4.7);
  const commentRatio = Math.min(1, input.commentLines / Math.max(1, loc + input.commentLines));
  const raw = 171
    - 5.2 * Math.log(volume)
    - 0.23 * input.cyclomatic
    - 16.2 * Math.log(loc)
    + 50 * Math.sin(Math.sqrt(2.4 * commentRatio));
  const nestingPenalty = Math.max(0, input.maxDepth - 3) * 3.5;
  return Math.max(0, Math.min(100, Math.round((raw * 100) / 171 - nestingPenalty)));
}

export type MaintainabilityBand = "healthy" | "watch" | "risky" | "critical";

/** Human-readable band for a maintainability index, using the conventional thresholds. */
export function maintainabilityBand(score: number): MaintainabilityBand {
  if (score >= 60) return "healthy";
  if (score >= 40) return "watch";
  if (score >= 20) return "risky";
  return "critical";
}
