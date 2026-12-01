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
 * merged now: it is reviewed, its checks passed (when the repo has that step), every
 * leaf it needs is merged and, for a stacked leaf, it targets its own target branch.
 * Facts: MergedFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateMerged(
  { pr },
  { place, stepIds, stateOfEarlierSteps },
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
  const canBeMergedNow =
    pr.state === "open" &&
    stateOfEarlierSteps["developer-review"] === "done" &&
    (!stepIds.includes("ci") || stateOfEarlierSteps.ci === "done") &&
    facts.waitsForLeaves.length === 0 &&
    pr.base === place.targetBranch
  return { state: canBeMergedNow ? "yours" : null, at: null, facts }
}
