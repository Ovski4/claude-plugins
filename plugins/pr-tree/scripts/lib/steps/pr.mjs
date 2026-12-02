// @ts-check
// Step "pr": the draft pull request of the leaf, read from GitHub.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} PrStepFacts
 * @property {number} number
 * @property {string} url
 * @property {"open" | "closed" | "merged"} prState `closed`: closed without being merged
 * @property {boolean} isDraft
 * @property {string} base the branch the pull request targets
 * @property {string[]} expectedBases the branches it may target: the leaf's target
 *   branch, and for a stacked leaf the branch of the leaf it is stacked on
 * @property {boolean} wasOpenedAsDraft
 * @property {number} selfReviews the reviews its own author submitted, and its
 *   comments that hold the settings' self-review marker
 * @property {boolean} isSelfReviewRequired
 * @property {number} resolvedThreads
 * @property {string[]} openThreadUrls the review threads not resolved: one may be left
 *   open for a question to the developer
 */

/**
 * Done when the leaf's branch has a pull request that targets the leaf's target branch
 * (or, for a stacked leaf, the branch of the leaf it is stacked on), was opened as a
 * draft, and, when the repo asks for a self-review, was reviewed by its own author (a
 * review, or a comment holding the settings' self-review marker).
 * Failed when it targets another branch, or was closed without being merged.
 * Facts: PrStepFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluatePr(
  { pr },
  { place, isSelfReviewRequired, selfReviewMarker },
) {
  if (!pr) return UNDECIDED
  const selfReviews =
    pr.selfReviewCount +
    pr.authorComments.filter((comment) => comment.includes(selfReviewMarker))
      .length
  const expectedBases = [
    place.targetBranch,
    ...(place.parentBranch === null ? [] : [place.parentBranch]),
  ]
  /** @type {PrStepFacts} */
  const facts = {
    number: pr.number,
    url: pr.url,
    prState: pr.state,
    isDraft: pr.isDraft,
    base: pr.base,
    expectedBases,
    wasOpenedAsDraft: pr.wasOpenedAsDraft,
    selfReviews,
    isSelfReviewRequired,
    resolvedThreads: pr.resolvedThreadCount,
    openThreadUrls: pr.openThreads.map((thread) => thread.url),
  }
  if (!expectedBases.includes(pr.base) || pr.state === "closed")
    return { state: "failed", at: null, facts }
  const isDone =
    pr.wasOpenedAsDraft && (!isSelfReviewRequired || selfReviews > 0)
  return { state: isDone ? "done" : null, at: null, facts }
}
