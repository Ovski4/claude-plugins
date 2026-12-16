// @ts-check
// What the rule of one step answers, and the answers every rule shares.

/**
 * @typedef {Record<string, string | number | boolean | string[] | Record<string, number>[]>} StepFacts
 * What was seen, as facts and never as sentences: the page and the commands compose
 * their texts from them. The keys of each step are fixed in its module. A list of
 * records holds numbers only: the step "code" splits its size by weight.
 */
/**
 * @typedef {object} StepOutcome
 * @property {"done" | "failed" | "running" | "waiting" | "yours" | "cancelled" | null} state
 *   null when the step's own rule does not decide: the step is then running or waiting
 *   by the rule common to all steps (computeState.mjs)
 * @property {string | null} at when the step reached its state, ISO 8601 in UTC; null
 *   when nothing dates it
 * @property {StepFacts} facts
 */
/**
 * @typedef {object} StepContext what a rule needs beside the leaf's facts
 * @property {import("../plan.mjs").Leaf} leaf
 * @property {import("../plan.mjs").PlanSettings} planSettings
 * @property {string[]} excludedGlobs the files left out of a leaf's size
 * @property {import("../countLeafLines.mjs").LeafSize | null} size the leaf's size; null
 *   before the leaf has a branch
 * @property {boolean} isLaunchLive whether an agent is at work on the leaf
 * @property {boolean} isFollowUpLive whether that agent takes up a leaf whose first
 *   agent finished
 * @property {boolean} hasQuestionWaiting whether a question of the leaf waits for the
 *   developer's answer, or for the orchestrator to act on it
 * @property {boolean} hasDeveloperRequestWaiting whether what the developer asked on
 *   the leaf's pull request waits for the orchestrator: a review comment it has neither
 *   answered nor marked handled, or a request for changes it has not launched an agent
 *   on. The pull request is about to be answered or changed
 * @property {import("../leafPlace.mjs").LeafPlace} place where the leaf stands among
 *   the leaves of its plan
 * @property {boolean} isSelfReviewRequired whether the repo asks the author of a pull
 *   request to review it
 * @property {string} selfReviewMarker the text that makes a comment of a PR's author
 *   count as its self-review
 * @property {string | null} reviewedLabel the label that is the developer's sign of
 *   review; null when the sign is "marked ready"
 * @property {string[]} stepIds the steps the leaf has, in checklist order
 * @property {Record<string, StepOutcome["state"]>} stateOfEarlierSteps per step id, what
 *   the rules of the steps before this one in the checklist decided
 */
/**
 * @typedef {(leafFacts: import("../leafFacts.mjs").LeafFacts, context: StepContext) => StepOutcome} StepRule
 */

/** @type {StepOutcome} */
export const UNDECIDED = { state: null, at: null, facts: {} }
