// @ts-check
// What waits for the orchestrator, in the order to do it, each item with what to run:
// what `pr-tree next` prints. Pure.
// TODO: missing, with what brings each: `launch`, `offer-wave` and `stalled` (the waves);
// `retarget` and `update-stacked` (the stacked pull requests); `open-integration-pr`,
// `cleanup` and `retrospective` (the end of a branch, of a leaf, of the story);
// `review-plan` and `respond-review` (the review of the plan by a fresh agent);
// `run-held-back`; `lockfile-uncovered` and `unlinked-thread` (the steps `ci` and `pr`
// do not tell them yet); `sync-jira` (the reading of Jira).
import { findStepOfChecklist } from "./stepCatalog.mjs"

/**
 * @typedef {"apply-correction" | "approve-plan" | "apply-answer" | "check-report" | "rerun-ci"} OrchestratorItemType
 * `apply-correction`: the developer asked to change the plan. `approve-plan`: they
 * approved it. `apply-answer`: they answered a leaf's question. `check-report`: an
 * agent reported and nobody checked its work. `rerun-ci`: a check of a pull request was
 * cancelled.
 */
/**
 * @typedef {object} OrchestratorItem
 * @property {OrchestratorItemType} type
 * @property {string | null} leaf the leaf it is about; null when it is about the plan or
 *   a feature branch
 * @property {string} reason why it waits, in one line
 * @property {string} action what the orchestrator does, with the commands to run
 */

// The order of the spec's § 11.1: the plan first, then what holds an agent's work or
// the developer's review back.
const TYPES_IN_ORDER = /** @type {OrchestratorItemType[]} */ ([
  "apply-correction",
  "approve-plan",
  "apply-answer",
  "check-report",
  "rerun-ci",
])

// The inbox types that ask for a change of plan.json, which only the orchestrator writes.
const TYPES_THAT_CHANGE_THE_PLAN = [
  "plan-correction",
  "plan-setting",
  "plan-answer",
]

/**
 * @param {{ option?: number, words?: string }} answer
 * @param {string[]} [options] those the answer picks from, when they are known
 * @returns {string} the answer as the developer gave it: `option 1 « No, 12 »`
 */
function describeAnswer({ option, words }, options) {
  const optionText = options?.[/** @type {number} */ (option)]
  return [
    option !== undefined &&
      `option ${option}${optionText === undefined ? "" : ` « ${optionText} »`}`,
    words !== undefined && `« ${words} »`,
  ]
    .filter(Boolean)
    .join(", ")
}

/**
 * @param {import("./inbox.mjs").InboxItem} item one that changes the plan
 * @returns {string} what the developer asked, in one line
 */
function describeChangeOfPlan(item) {
  if (item.type === "plan-setting")
    return `the developer set ${item.setting} to ${JSON.stringify(item.value)}`
  if (item.type === "plan-answer")
    return `the developer answered the plan's question ${item.question}: ${describeAnswer(item)}`
  return `the developer corrects ${item.leaf === undefined ? "the plan" : `the leaf ${item.leaf}`}: « ${item.words} »`
}

/**
 * @param {object} facts
 * @param {string} facts.story the story's key, as the commands take it
 * @param {import("./computeState.mjs").Group[]} facts.groups
 * @param {import("./inbox.mjs").InboxItem[]} facts.inboxItems every item of the plan's
 *   inbox, consumed or not
 * @returns {OrchestratorItem[]} by type, in the order to do them; within a type, the
 *   inbox's order, then the plan's
 */
export function buildOrchestratorQueue({ story, groups, inboxItems }) {
  /** @type {OrchestratorItem[]} */
  const items = []
  for (const item of inboxItems) {
    if (item.consumedAt !== undefined) continue
    if (TYPES_THAT_CHANGE_THE_PLAN.includes(item.type))
      items.push({
        type: "apply-correction",
        leaf: item.leaf ?? null,
        reason: describeChangeOfPlan(item),
        action: `change plan.json, then: pr-tree plan render ${story}${item.leaf === undefined ? "" : ` --corrected ${item.leaf}`}; pr-tree inbox done ${story} ${item.id}`,
      })
    if (item.type === "plan-approved")
      items.push({
        type: "approve-plan",
        leaf: null,
        reason: "the developer approved the plan",
        action: `pr-tree plan approve ${story} --inbox ${item.id}`,
      })
  }
  for (const group of groups) {
    for (const leaf of group.leaves) {
      /** @param {string} stepId */
      const stateOfStep = (stepId) =>
        findStepOfChecklist(leaf.steps, stepId).state
      for (const question of leaf.questions)
        if (question.status === "answered")
          items.push({
            type: "apply-answer",
            leaf: leaf.id,
            // A questions.json changed by hand may mark a question answered and
            // hold no answer.
            reason: `the developer answered the question ${question.id} « ${question.text} »${question.answer ? `: ${describeAnswer(question.answer, question.options)}` : ""}`,
            action: `act on the answer, then: pr-tree question apply ${story} ${question.id} --how <commit|no-change|new-leaf|designer-asked|brief-note>`,
          })
      if (
        leaf.pr &&
        leaf.status !== "merged" &&
        stateOfStep("report") === "done" &&
        !["done", "not-applicable"].includes(stateOfStep("orchestrator-check"))
      )
        items.push({
          type: "check-report",
          leaf: leaf.id,
          reason: `the agent of the leaf ${leaf.id} reported, and its work is not checked at the last commit of its pull request #${leaf.pr.number}`,
          action: `pr-tree check ${leaf.id} --story ${story}`,
        })
      if (leaf.pr && stateOfStep("ci") === "cancelled")
        items.push({
          type: "rerun-ci",
          leaf: leaf.id,
          reason: `a check of the pull request #${leaf.pr.number} of the leaf ${leaf.id} was cancelled`,
          action: buildRerunAction(leaf.launch.branch),
        })
    }
    const integration = group.integration
    if (
      integration?.pr &&
      findStepOfChecklist(integration.steps, "ci").state === "cancelled"
    )
      items.push({
        type: "rerun-ci",
        leaf: null,
        reason: `a check of the pull request #${integration.pr.number} of ${group.branch} was cancelled`,
        action: buildRerunAction(group.branch),
      })
  }
  // The sort keeps the order the items were found in within a type.
  return items.sort(
    (item, other) =>
      TYPES_IN_ORDER.indexOf(item.type) - TYPES_IN_ORDER.indexOf(other.type),
  )
}

/**
 * @param {string | null} branch the head of the pull request whose check was cancelled
 * @returns {string} how to start the cancelled run again: GitHub's answer kept by
 *   pr-tree names the checks, not their runs
 */
const buildRerunAction = (branch) =>
  `gh run list --branch ${branch} --status cancelled, then for each run: gh run rerun <run>`

/**
 * @param {string} story the story's key
 * @param {OrchestratorItem[]} queue
 * @returns {string} the queue for the orchestrator: each item with why it waits, then
 *   what to run
 */
export const describeOrchestratorQueue = (story, queue) =>
  queue.length === 0
    ? `Nothing waits for the orchestrator on ${story}.`
    : [
        `What waits for the orchestrator on ${story}, in the order to do it:`,
        ...queue.flatMap(({ type, reason, action }, position) => [
          `${position + 1}. ${type}: ${reason}`,
          `   Do: ${action}`,
        ]),
      ].join("\n")
