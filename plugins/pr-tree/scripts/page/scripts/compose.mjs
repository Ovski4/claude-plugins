// @ts-check
// What the page works out from the facts it received before it draws anything: how a
// leaf's place in the plan is said, whether its box can be ticked, whether the approval
// is offered. Pure: no document here.
import { isLeafCorrected } from "./corrections.mjs"

/** @typedef {import("../../lib/planPageData.mjs").PlanPageData} PlanPageData */
/** @typedef {import("../../lib/planPageData.mjs").PageLeaf} PageLeaf */

/** @typedef {import("../../lib/planPageData.mjs").LeafPlanState} LeafPlanState */

/**
 * @param {LeafPlanState} leafPlanState
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {string} "Prête", "À décider", or the short name of the broken rule
 */
export const describeLeafPlanState = (leafPlanState, translate) =>
  leafPlanState.state === "problem"
    ? translate(`rule.${leafPlanState.rule}.short`)
    : translate(`leafState.${leafPlanState.state}`)

/**
 * @typedef {object} LeafCheck the box the developer ticks once they read a leaf
 * @property {string} leafId
 * @property {string} hash what is kept when the box is ticked: the leaf's `readHash`
 * @property {"problem" | "to-decide" | "brief-edited" | "corrected" | null} whyNotYet
 *   why the box cannot be ticked; null when it can
 */

/**
 * @param {PlanPageData} pageData
 * @param {import("./corrections.mjs").Correction[]} corrections
 * @returns {LeafCheck[]} one per leaf, in the plan's order
 */
export const listLeafChecks = (pageData, corrections) =>
  pageData.leaves.map((leaf) => ({
    leafId: leaf.id,
    hash: leaf.readHash,
    whyNotYet:
      leaf.planState.state !== "ready"
        ? leaf.planState.state
        : isLeafCorrected(corrections, leaf.id, pageData.questions)
          ? "corrected"
          : null,
  }))

/**
 * @param {LeafCheck[]} leafChecks
 * @param {string[]} tickedHashes what the developer read of each leaf they ticked
 * @returns {LeafCheck[]} the boxes that can be ticked and are not
 */
export const listChecksLeftToTick = (leafChecks, tickedHashes) =>
  leafChecks.filter(
    (check) => check.whyNotYet === null && !tickedHashes.includes(check.hash),
  )

/**
 * Why the page does not offer to approve the plan.
 * @param {PlanPageData} pageData
 * @param {import("./corrections.mjs").Correction[]} corrections
 * @returns {"done" | "problems" | "questions" | "briefs" | "corrections" | null} `done`:
 *   the plan is approved as it is. `problems`: it breaks a rule the page lists.
 *   `questions`: the only rule it breaks is that a question waits for an answer.
 *   `briefs`: a brief was edited by hand since the last render. `corrections`: some wait
 *   to be sent. null: the approval is offered.
 */
export function findWhyApprovalIsNotOffered(pageData, corrections) {
  if (pageData.approval.state === "approved") return "done"
  if (pageData.breaksRule) {
    const listsProblem =
      pageData.planProblems.length > 0 ||
      pageData.leaves.some((leaf) => leaf.problems.length > 0)
    return listsProblem ? "problems" : "questions"
  }
  if (pageData.leaves.some((leaf) => leaf.planState.state === "brief-edited"))
    return "briefs"
  return corrections.length ? "corrections" : null
}
