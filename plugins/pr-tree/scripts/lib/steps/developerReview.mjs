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
 *   absent for a draft, and for a pull request opened ready
 * @property {boolean} isLastPushKnown whether GitHub said when the branch last received
 *   a push: without it, a commit pushed after the review cannot be seen
 * @property {boolean} wasPushedAfterReady whether a push reached the branch after the
 *   pull request was last marked ready: what was reviewed is not what would be merged
 */

/**
 * Done when the pull request is merged, or is ready with no push after it was last
 * marked ready. The developer's move (`yours`) for a draft whose agent reported, and
 * for a ready pull request that received a push since: to have it reviewed again, it is
 * made a draft and marked ready once more.
 * Facts: DeveloperReviewFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateDeveloperReview({ pr }, { stateOfEarlierSteps }) {
  if (!pr || pr.state === "closed") return UNDECIDED
  const wasPushedAfterReady =
    pr.lastPushedAt !== null &&
    pr.lastMarkedReadyAt !== null &&
    pr.lastPushedAt > pr.lastMarkedReadyAt
  /** @type {DeveloperReviewFacts} */
  const facts = {
    isDraft: pr.isDraft,
    ...(pr.lastMarkedReadyAt !== null &&
      !pr.isDraft && { markedReadyAt: pr.lastMarkedReadyAt }),
    isLastPushKnown: pr.lastPushedAt !== null,
    wasPushedAfterReady,
  }
  if (pr.state === "merged")
    return { state: "done", at: pr.lastMarkedReadyAt, facts }
  if (pr.isDraft)
    return {
      state: stateOfEarlierSteps.report === "done" ? "yours" : null,
      at: null,
      facts,
    }
  return wasPushedAfterReady
    ? { state: "yours", at: null, facts }
    : { state: "done", at: pr.lastMarkedReadyAt, facts }
}
