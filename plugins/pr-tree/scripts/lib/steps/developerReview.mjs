// @ts-check
// Step "developer-review": the developer reviews the pull request on GitHub and says so
// by marking it "ready for review", or by putting on it the label the settings name
// (`github.reviewedLabel`). Agents open the pull requests with the developer's own
// account and may do neither: that sign is taken as the developer's review.
// The review is the developer's move once the agent finished and, in a repo that keeps
// that step, the orchestrator checked what it reported, while nothing the developer
// asked on the pull request waits for the orchestrator.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} DeveloperReviewFacts
 * @property {boolean} isDraft
 * @property {string} [reviewedLabel] the label that is the developer's sign of review;
 *   absent when the sign is "marked ready"
 * @property {string} [reviewedAt] when the sign was last given: the pull request last
 *   marked ready, or the label last put on. Absent while the sign is not there, and when
 *   GitHub does not say when it was given
 * @property {boolean} isReviewed whether the sign of review is there now
 * @property {boolean} isLastPushKnown false when a commit pushed after the review could
 *   not be seen: GitHub did not say when the branch of an open pull request last
 *   received a push. True for a merged pull request, which receives none
 * @property {boolean} wasPushedAfterReview whether a push reached the branch after the
 *   sign was last given: what was reviewed is not what would be merged
 */

/**
 * Done when the pull request is merged, or carries the sign of review with no push
 * since. The developer's move (`yours`) once the agent finished (its report accepted, or
 * its launch ended in a repo without the report step), while the sign is not
 * there (a pull request opened ready was marked ready by nobody), and when a push came
 * after the sign: to review again, the developer takes the sign off and gives it again.
 * Facts: DeveloperReviewFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateDeveloperReview(
  { pr },
  {
    stateOfEarlierSteps,
    reviewedLabel,
    stepIds,
    isLaunchLive,
    isFollowUpLive,
    hasQuestionWaiting,
    hasDeveloperRequestWaiting,
  },
) {
  // While a follow-up works, what the developer reviewed is being changed: a sign of
  // review still on the pull request (a label stays when it is made a draft again)
  // stands for nothing, and nothing is the developer's move.
  if (!pr || pr.state === "closed" || (isFollowUpLive && pr.state !== "merged"))
    return UNDECIDED
  const label = pr.labels.find((each) => each.name === reviewedLabel)
  // Opened ready and never marked ready is no review; a label counts even when GitHub no
  // longer says when it was put on.
  const isReviewed =
    reviewedLabel === null
      ? !pr.isDraft && pr.lastMarkedReadyAt !== null
      : label !== undefined
  const reviewedAt =
    reviewedLabel === null
      ? isReviewed
        ? pr.lastMarkedReadyAt
        : null
      : (label?.addedAt ?? null)
  const wasPushedAfterReview =
    reviewedAt !== null &&
    pr.lastPushedAt !== null &&
    pr.lastPushedAt > reviewedAt
  /** @type {DeveloperReviewFacts} */
  const facts = {
    isDraft: pr.isDraft,
    ...(reviewedLabel !== null && { reviewedLabel }),
    isReviewed,
    ...(reviewedAt !== null && { reviewedAt }),
    // A label older than the label events read has no time to compare a push with.
    isLastPushKnown:
      pr.state === "merged" ||
      (pr.lastPushedAt !== null && !(isReviewed && reviewedAt === null)),
    wasPushedAfterReview,
  }
  if (pr.state === "merged") return { state: "done", at: reviewedAt, facts }
  if (isReviewed && !wasPushedAfterReview)
    return { state: "done", at: reviewedAt, facts }
  // In a repo that turned the report off, the agent is done when its launch ends.
  const hasAgentFinished = stepIds.includes("report")
    ? stateOfEarlierSteps.report === "done"
    : !isLaunchLive
  // In a repo that turned the report off, `pr-tree check` has no report to start from
  // and the orchestrator's check is not waited for.
  const isCheckedByOrchestrator =
    !stepIds.includes("orchestrator-check") ||
    !stepIds.includes("report") ||
    stateOfEarlierSteps["orchestrator-check"] === "done"
  // A question that waits comes first: its answer may change what is to review. So does
  // what the developer asked on the pull request: it is about to be answered or changed.
  const isDevelopersMove =
    !hasQuestionWaiting &&
    !hasDeveloperRequestWaiting &&
    (wasPushedAfterReview || (hasAgentFinished && isCheckedByOrchestrator))
  return { state: isDevelopersMove ? "yours" : null, at: null, facts }
}
