// @ts-check
// Step "merged": the developer merges the leaf's pull request on GitHub.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} MergedFacts
 * @property {string[]} waitsForLeaves the leaves it needs that are not merged yet
 * @property {boolean} waitsForNewBase true for a stacked leaf whose pull request still
 *   targets the branch of the leaf it is stacked on: it is merged once it targets the
 *   leaf's own target branch
 * @property {string} [mergedAt]
 */

/**
 * Done when the pull request is merged. The developer's move (`yours`) when it can be
 * merged now: every step before this one is done (the pull request, its captures, the
 * report, its checks, the review), every leaf it needs is merged, and it targets the
 * leaf's own target branch.
 * TODO: the orchestrator's check is not waited for: no command registers it yet.
 * Facts: MergedFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateMerged(
  { pr },
  { place, stateOfEarlierSteps, hasQuestionWaiting },
) {
  if (!pr) return UNDECIDED
  /** @type {MergedFacts} */
  const facts = {
    waitsForLeaves: place.neededLeafIdsNotMerged,
    waitsForNewBase:
      place.parentBranch !== null && pr.base !== place.targetBranch,
    ...(pr.mergedAt !== null && { mergedAt: pr.mergedAt }),
  }
  if (pr.state === "merged") return { state: "done", at: pr.mergedAt, facts }
  const isEveryEarlierStepDone = Object.entries(stateOfEarlierSteps).every(
    ([stepId, state]) => stepId === "orchestrator-check" || state === "done",
  )
  // A question that waits holds the merge: its answer may still change the leaf.
  const canBeMergedNow =
    pr.state === "open" &&
    !hasQuestionWaiting &&
    isEveryEarlierStepDone &&
    facts.waitsForLeaves.length === 0 &&
    pr.base === place.targetBranch
  return { state: canBeMergedNow ? "yours" : null, at: null, facts }
}
