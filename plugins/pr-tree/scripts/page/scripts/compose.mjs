// @ts-check
// What the page works out from the facts it received before it draws anything: where a
// leaf stands in the plan, whether its box can be ticked, what was read when it was
// ticked. Pure: no document here.
import { isLeafCorrected } from "./corrections.mjs"

/** @typedef {import("../../lib/planPageData.mjs").PlanPageData} PlanPageData */
/** @typedef {import("../../lib/planPageData.mjs").PageLeaf} PageLeaf */

/**
 * @typedef {{ state: "ready" } | { state: "to-decide" } | { state: "problem", rule: string }} LeafPlanState
 * Where a leaf stands in the plan. `to-decide`: a question about it waits for the
 * developer. `problem`: it breaks a rule; `rule` is the first one. `ready`: neither.
 */

/**
 * @param {PageLeaf} leaf
 * @param {PlanPageData["questions"]} questions
 * @returns {LeafPlanState}
 */
export function findLeafPlanState(leaf, questions) {
  const hasOpenQuestion = questions.some(
    (question) =>
      question.about.includes(leaf.id) && question.answer === undefined,
  )
  if (hasOpenQuestion) return { state: "to-decide" }
  return leaf.problems.length
    ? { state: "problem", rule: leaf.problems[0].rule }
    : { state: "ready" }
}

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
 * A short fingerprint of what the developer read of a leaf: its fields and its brief. A
 * page drawn again from a changed plan keeps the ticks of the leaves that did not change.
 * @param {PageLeaf} leaf
 * @returns {string}
 */
export function hashWhatIsReadOfLeaf(leaf) {
  const { problems: _problems, warnings: _warnings, ...whatIsRead } = leaf
  let hash = 5381
  for (const character of JSON.stringify(whatIsRead))
    hash = (hash * 33 + character.charCodeAt(0)) % 4294967296
  return `${leaf.id}:${hash.toString(36)}`
}

/**
 * @typedef {object} LeafCheck the box the developer ticks once they read a leaf
 * @property {string} leafId
 * @property {string} hash what is kept when the box is ticked
 * @property {"problem" | "to-decide" | "corrected" | null} whyNotYet why the box cannot
 *   be ticked; null when it can
 */

/**
 * @param {PlanPageData} pageData
 * @param {import("./corrections.mjs").Correction[]} corrections
 * @returns {LeafCheck[]} one per leaf, in the plan's order
 */
export const listLeafChecks = (pageData, corrections) =>
  pageData.leaves.map((leaf) => {
    const { state } = findLeafPlanState(leaf, pageData.questions)
    return {
      leafId: leaf.id,
      hash: hashWhatIsReadOfLeaf(leaf),
      whyNotYet:
        state !== "ready"
          ? state
          : isLeafCorrected(corrections, leaf.id, pageData.questions)
            ? "corrected"
            : null,
    }
  })

/**
 * Why the page does not offer to approve the plan.
 * @param {PlanPageData} pageData
 * @param {import("./corrections.mjs").Correction[]} corrections
 * @returns {"done" | "problems" | "corrections" | null} `done`: the plan is approved as
 *   it is. `problems`: it breaks a rule. `corrections`: some wait to be sent. null: the
 *   approval is offered.
 */
export function findWhyApprovalIsNotOffered(pageData, corrections) {
  if (pageData.approval.state === "approved") return "done"
  const breaksRule =
    pageData.planProblems.length > 0 ||
    pageData.leaves.some((leaf) => leaf.problems.length > 0)
  if (breaksRule) return "problems"
  return corrections.length ? "corrections" : null
}
