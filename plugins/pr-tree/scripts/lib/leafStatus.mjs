// @ts-check
// One word that says where a leaf stands, for the last column of the tree. Pure.
import { findStepOfChecklist } from "./stepCatalog.mjs"

/**
 * @typedef {"merged" | "failed" | "mergeable" | "question" | "to-review" | "ready" | "running" | "reported" | "launchable" | "blocked" | "planned"} LeafStatus
 * `merged`: its pull request is merged. `failed`: one of its steps failed. `mergeable`:
 * the developer can merge it now. `question`: a question its agent asked waits for the
 * developer's answer, or for the orchestrator to act on it. `to-review`: the developer's review is awaited.
 * `ready`: reviewed, and it waits for something else before its merge. `running`: an
 * agent is at work on it. `reported`: its agent reported, and neither the review nor
 * the merge is the developer's move yet. `launchable`: never launched, the plan is approved and what
 * it needs is there. `blocked`: never launched, and a leaf it needs is not there yet.
 * `planned`: never launched, in a plan that is not approved.
 */

/**
 * The first status that fits, in the order of LeafStatus.
 * @param {object} facts
 * @param {import("./computeState.mjs").StepState[]} facts.steps the leaf's checklist
 * @param {{ live: boolean, since: string | null }} facts.launch
 * @param {{ met: boolean }[]} facts.needs
 * @param {boolean} facts.isPlanApproved
 * @param {boolean} facts.hasQuestionWaiting
 * @returns {LeafStatus}
 */
export function findLeafStatus({
  steps,
  launch,
  needs,
  isPlanApproved,
  hasQuestionWaiting,
}) {
  /** @param {string} stepId */
  const stateOf = (stepId) => findStepOfChecklist(steps, stepId).state
  if (stateOf("merged") === "done") return "merged"
  if (steps.some((step) => step.state === "failed")) return "failed"
  if (stateOf("merged") === "yours") return "mergeable"
  // While a follow-up applies an answer, the leaf is at work: the question shows again
  // once it reported, until the orchestrator says how the answer was applied.
  if (hasQuestionWaiting && !launch.live) return "question"
  // What the pull request says comes before the launch: an agent is no longer at work
  // once the review is the developer's move, a launch being live until its report.
  if (stateOf("developer-review") === "yours") return "to-review"
  if (stateOf("developer-review") === "done") return "ready"
  if (launch.live) return "running"
  if (launch.since !== null) return "reported"
  if (needs.some((need) => !need.met)) return "blocked"
  return isPlanApproved ? "launchable" : "planned"
}
