// @ts-check
// Step "captures-pr": the captures of a `ui` leaf in its pull request's description.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} CapturesPrFacts
 * @property {number} images the images of the pull request's description
 * @property {boolean} isRegressionProofRequired whether the plan asks the leaf to prove
 *   it changed nothing else on the screens: it touches a shared component
 * @property {number} [regressionPairs] the before / after captures the agent compared,
 *   as its report says; absent while the report gives none
 * @property {number} [differingPixels] the pixels that differ over those pairs
 */

/**
 * Done when the pull request's description holds at least one image and, for a leaf
 * the plan asks a regression proof of, when the agent's report gives its comparison.
 * The comparison is the agent's word: no script computes it.
 * Facts: CapturesPrFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateCapturesPr({ pr, report }, { leaf }) {
  if (!pr) return UNDECIDED
  const regression = report?.report.regression
  /** @type {CapturesPrFacts} */
  const facts = {
    images: pr.imageCount,
    isRegressionProofRequired: leaf.regressionProof,
    ...(regression && {
      regressionPairs: regression.pairs,
      differingPixels: regression.differingPixels,
    }),
  }
  const isDone =
    pr.imageCount > 0 && (!leaf.regressionProof || regression !== undefined)
  return { state: isDone ? "done" : null, at: null, facts }
}
