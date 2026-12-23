// @ts-check
// What the page works out from the facts it received before it draws anything: how a
// leaf's place in the plan is said, whether its box can be ticked, whether the approval
// is offered. Pure: no document here.
import { isLeafCorrected } from "./corrections.mjs"

/** @typedef {import("../../lib/planPageData.mjs").PlanPageData} PlanPageData */
/** @typedef {import("../../lib/planPageData.mjs").PageLeaf} PageLeaf */

/** @typedef {import("../../lib/planPageData.mjs").LeafPlanState} LeafPlanState */
/** @typedef {import("../../lib/computeState.mjs").State} State */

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
 * @param {PageLeaf} leaf
 * @param {PageLeaf | undefined} pickedLeaf the leaf the panel shows, if any
 * @returns {"needed-by-picked" | "waits-for-picked" | null} what links the leaf to the
 *   picked one: the picked leaf needs it, or it needs the picked leaf; null for no
 *   direct link, and for the picked leaf itself
 */
export function findDependencyOnPickedLeaf(leaf, pickedLeaf) {
  if (!pickedLeaf) return null
  if (pickedLeaf.needs.includes(leaf.id)) return "needed-by-picked"
  if (leaf.needs.includes(pickedLeaf.id)) return "waits-for-picked"
  return null
}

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
 * @param {WaitingForOrchestrator} waiting what the developer sent and the orchestrator
 *   has not acted on yet
 * @returns {"done" | "sent" | "problems" | "questions" | "briefs" | "corrections" | "correctionsSent" | null}
 *   `done`: the plan is approved as it is. `sent`: the developer approved it, and the
 *   orchestrator has not recorded it yet. `problems`: it breaks a rule the page lists.
 *   `questions`: the only rule it breaks is that a question waits for an answer.
 *   `briefs`: a brief was edited by hand since the last render. `corrections`: some wait
 *   to be sent. `correctionsSent`: some were sent, and the plan approved now would be
 *   another plan once they are applied. null: the approval is offered.
 */
export function findWhyApprovalIsNotOffered(pageData, corrections, waiting) {
  if (pageData.approval.state === "approved") return "done"
  if (waiting.isApprovalWaiting) return "sent"
  if (pageData.breaksRule) {
    const listsProblem =
      pageData.planProblems.length > 0 ||
      pageData.leaves.some((leaf) => leaf.problems.length > 0)
    return listsProblem ? "problems" : "questions"
  }
  if (pageData.leaves.some((leaf) => leaf.planState.state === "brief-edited"))
    return "briefs"
  if (corrections.length) return "corrections"
  return waiting.isPlanChangeWaiting ? "correctionsSent" : null
}

/**
 * @typedef {object} WaitingForOrchestrator
 * @property {boolean} isPlanChangeWaiting corrections of the plan
 * @property {boolean} isApprovalWaiting an approval of the plan as it is
 */

/**
 * @param {State | null} state the state of the plan as last known; null when none is
 * @param {"corrections" | "approval" | null} keptSinceState what this page handed over
 *   that the state does not hold yet
 * @returns {WaitingForOrchestrator} what the developer sent from this page or another,
 *   and the orchestrator has not acted on yet
 */
export const findWhatWaitsForOrchestrator = (state, keptSinceState) => ({
  isPlanChangeWaiting:
    keptSinceState === "corrections" ||
    (state?.waitingInInbox.isPlanChangeWaiting ?? false),
  isApprovalWaiting:
    keptSinceState === "approval" ||
    (state?.waitingInInbox.isApprovalWaiting ?? false),
})

/**
 * @param {PlanPageData} pageData what the page was drawn from
 * @param {State} state the state of the plan a server just sent
 * @returns {boolean} whether the plan is no longer the one the page shows: it was
 *   changed, or approved, since the page was opened
 */
export const isPlanOfPageOutdated = (pageData, state) =>
  state.plan.hash !== pageData.planHash ||
  (state.plan.status === "approved") !==
    (pageData.approval.state === "approved")
