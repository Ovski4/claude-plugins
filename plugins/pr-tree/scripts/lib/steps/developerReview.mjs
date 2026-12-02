// @ts-check
// Step "developer-review": the developer reviews the pull request on GitHub and marks
// it "ready for review" when satisfied. Agents open the pull requests with the
// developer's own account and may not mark one ready: a ready pull request is taken as
// reviewed by the developer.
// TODO: the step becomes the developer's move as soon as the agent's report is
// accepted. It should also wait for the orchestrator's check of the report, and stay
// behind a question that waits for an answer: both come with the commands of the
// orchestrator's loop (`check`, the questions).
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} DeveloperReviewFacts
 * @property {boolean} isDraft
 * @property {string} [markedReadyAt] when the pull request was last marked ready;
 *   absent for a draft, and for a pull request opened ready and never made a draft
 * @property {boolean} isLastPushKnown false when a commit pushed after the review could
 *   not be seen: GitHub did not say when the branch of an open pull request last
 *   received a push. True for a merged pull request, which receives none
 * @property {boolean} wasPushedAfterReady whether a push reached the branch of a ready
 *   pull request after it was last marked ready: what was reviewed is not what would
 *   be merged
 */

/**
 * Done when the pull request is merged, or was marked ready with no push since. The
 * developer's move (`yours`) once the agent reported, for a draft and for a pull
 * request opened ready, which nobody marked ready; and for a pull request that
 * received a push after it was marked ready: to have it reviewed again, it is made a
 * draft and marked ready once more.
 * Facts: DeveloperReviewFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateDeveloperReview({ pr }, { stateOfEarlierSteps }) {
  if (!pr || pr.state === "closed") return UNDECIDED
  const markedReadyAt = pr.isDraft ? null : pr.lastMarkedReadyAt
  const wasPushedAfterReady =
    markedReadyAt !== null &&
    pr.lastPushedAt !== null &&
    pr.lastPushedAt > markedReadyAt
  /** @type {DeveloperReviewFacts} */
  const facts = {
    isDraft: pr.isDraft,
    ...(markedReadyAt !== null && { markedReadyAt }),
    isLastPushKnown: pr.state === "merged" || pr.lastPushedAt !== null,
    wasPushedAfterReady,
  }
  if (pr.state === "merged") return { state: "done", at: markedReadyAt, facts }
  if (markedReadyAt !== null && !wasPushedAfterReady)
    return { state: "done", at: markedReadyAt, facts }
  const isDevelopersMove =
    wasPushedAfterReady || stateOfEarlierSteps.report === "done"
  return { state: isDevelopersMove ? "yours" : null, at: null, facts }
}
