// @ts-check
// One word that says where a leaf stands, for the last column of the tree. Pure.
import { findStepOfChecklist } from "./stepCatalog.mjs"

/**
 * @typedef {"cancelled" | "merged" | "mergeable" | "ci-failed" | "to-review" | "question" | "failed" | "ready" | "running" | "reported" | "launchable" | "blocked" | "planned"} LeafStatus
 * `cancelled`: the developer gave it up, whatever was done of it. `merged`: its pull
 * request is merged. `mergeable`: the developer can merge it now.
 * `ci-failed`: the developer reviewed it, a check of its last commit failed and nothing
 * else is under way: it cannot be merged as it is, and the developer asks for changes.
 * `to-review`: the developer's review is awaited. `question`: a question its agent asked
 * waits for the developer's answer, or, when no step failed, for the orchestrator to act
 * on it. `failed`: one of its steps failed, and nothing on the leaf is the developer's
 * move. `ready`: reviewed, and it waits for something else before its merge. `running`:
 * an agent is at work on it. `reported`: its agent reported, and neither the review nor
 * the merge is the developer's move yet. `launchable`: never launched, the developer's
 * approval covers it and what it needs is there. `blocked`: never launched, and a leaf it
 * needs is not there yet. `planned`: never launched, and no approval covers it: the plan
 * was never approved, or the leaf was added or changed since.
 */

/**
 * The first status that fits, in the order of LeafStatus.
 * @param {object} facts
 * @param {import("./computeState.mjs").StepState[]} facts.steps the leaf's checklist
 * @param {{ live: boolean, since: string | null }} facts.launch
 * @param {{ met: boolean }[]} facts.needs
 * @param {boolean} facts.isCancelled whether the developer gave the leaf up
 * @param {boolean} facts.isCoveredByApproval whether the developer approved the leaf
 *   as it is (doesApprovalCoverLeaf)
 * @param {"developer" | "orchestrator" | null} facts.questionsWaitFor whose move the
 *   leaf's questions are; null when none waits
 * @returns {LeafStatus}
 */
export function findLeafStatus({
  steps,
  launch,
  needs,
  isCancelled,
  isCoveredByApproval,
  questionsWaitFor,
}) {
  /** @param {string} stepId */
  const stateOf = (stepId) => findStepOfChecklist(steps, stepId).state
  if (isCancelled) return "cancelled"
  if (stateOf("merged") === "done") return "merged"
  // A move of the developer comes before a failed step: the step "merged" weighs what
  // holds the merge, and the developer who reviews sees the failure and asks for changes.
  if (stateOf("merged") === "yours") return "mergeable"
  if (findStepOfChecklist(steps, "merged").facts.isFailedCiTheDevelopersMove)
    return "ci-failed"
  // What the pull request says comes before the launch: an agent is no longer at work
  // once the review is the developer's move, a launch being live until its report.
  if (stateOf("developer-review") === "yours") return "to-review"
  // While a follow-up applies an answer, the leaf is at work: the question shows again
  // once it reported, until the orchestrator says how the answer was applied.
  const isQuestionShown = questionsWaitFor !== null && !launch.live
  if (isQuestionShown && questionsWaitFor === "developer") return "question"
  if (steps.some((step) => step.state === "failed")) return "failed"
  if (isQuestionShown) return "question"
  if (stateOf("developer-review") === "done") return "ready"
  if (launch.live) return "running"
  if (launch.since !== null) return "reported"
  if (needs.some((need) => !need.met)) return "blocked"
  return isCoveredByApproval ? "launchable" : "planned"
}
