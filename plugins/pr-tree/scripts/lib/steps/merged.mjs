// @ts-check
// Step "merged": the developer merges the leaf's pull request on GitHub.
import { CI_STATES_THAT_HOLD_THE_MERGE } from "./ci.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} MergedFacts
 * @property {string[]} waitsForLeaves the leaves it needs that are not merged yet
 * @property {boolean} waitsForNewBase true for a stacked leaf whose pull request still
 *   targets the branch of the leaf it is stacked on: it is merged once it targets the
 *   leaf's own target branch
 * @property {string[]} [stepsNotDone] for a pull request not merged, the steps before the
 *   developer's review that are not done, in checklist order: they do not hold the
 *   merge, and the developer merges knowing them
 * @property {boolean} [isFailedCiTheDevelopersMove] for a pull request not merged: true
 *   when the developer reviewed it, nothing else is under way on the leaf, and a check
 *   of its last commit failed. It cannot be merged as it is, and the developer asks for
 *   changes on it; a leaf it needs or its base do not change that
 * @property {string} [mergedAt]
 */

/**
 * Done when the pull request is merged. The developer's move (`yours`) once they
 * reviewed it (the step "developer-review" done), unless something else is under way on
 * the leaf: an agent at work, a question that waits, a review comment or a request for
 * changes of the developer that waits for the orchestrator, the orchestrator's check of
 * a report at the last commit, the CI running, failed or cancelled, a leaf it needs not
 * merged, or a base other than the leaf's own target branch. A draft is never theirs to
 * merge: GitHub merges no draft, and the label that can sign the review leaves the pull
 * request a draft. The other steps before the review hold nothing: those not done are
 * listed in the facts. A failed CI on a reviewed pull request with nothing else under
 * way is the developer's move too, though not a merge: the facts say so.
 * Facts: MergedFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateMerged(
  { pr },
  {
    place,
    stateOfEarlierSteps,
    isLaunchLive,
    hasQuestionWaiting,
    hasDeveloperRequestWaiting,
  },
) {
  if (!pr) return UNDECIDED
  const waitsForNewBase =
    place.parentBranch !== null && pr.base !== place.targetBranch
  if (pr.state === "merged")
    return {
      state: "done",
      at: pr.mergedAt,
      facts: {
        waitsForLeaves: place.neededLeafIdsNotMerged,
        waitsForNewBase,
        ...(pr.mergedAt !== null && { mergedAt: pr.mergedAt }),
      },
    }
  // The orchestrator checks a report: without one there is nothing it can check, and
  // its step is one of the steps not done.
  const isOrchestratorCheckWaiting =
    stateOfEarlierSteps.report === "done" &&
    "orchestrator-check" in stateOfEarlierSteps &&
    stateOfEarlierSteps["orchestrator-check"] !== "done"
  const isReviewedWithNothingUnderWay =
    pr.state === "open" &&
    stateOfEarlierSteps["developer-review"] === "done" &&
    !isLaunchLive &&
    !hasQuestionWaiting &&
    !hasDeveloperRequestWaiting &&
    !isOrchestratorCheckWaiting
  /** @type {MergedFacts} */
  const facts = {
    waitsForLeaves: place.neededLeafIdsNotMerged,
    waitsForNewBase,
    stepsNotDone: Object.entries(stateOfEarlierSteps)
      .filter(
        ([stepId, state]) => stepId !== "developer-review" && state !== "done",
      )
      .map(([stepId]) => stepId),
    // Its CI is about this pull request alone: the leaves it needs and its base are not.
    isFailedCiTheDevelopersMove:
      isReviewedWithNothingUnderWay && stateOfEarlierSteps.ci === "failed",
  }
  const canBeMergedNow =
    isReviewedWithNothingUnderWay &&
    !pr.isDraft &&
    !CI_STATES_THAT_HOLD_THE_MERGE.includes(stateOfEarlierSteps.ci ?? "") &&
    facts.waitsForLeaves.length === 0 &&
    pr.base === place.targetBranch
  return { state: canBeMergedNow ? "yours" : null, at: null, facts }
}
