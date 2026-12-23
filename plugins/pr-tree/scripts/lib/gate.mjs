// @ts-check
// The gate an agent passes right before it opens its PR: every step before the PR must
// be done for the commit the branch is on. It is what makes a skipped step visible to
// the agent itself.
import { keepProblems } from "./commandFailure.mjs"
import { describeAcceptedSize } from "./countLeafLines.mjs"
import { describeStep } from "./statusText.mjs"

/**
 * What to do for each step the gate waits for.
 * @type {Record<string, string>}
 */
const WAY_TO_GET_STEP_DONE = {
  setup: "run pr-tree run setup",
  "captures-before":
    "register them with pr-tree capture before <folder>, which is only possible before the leaf changes a file",
  code: "commit the leaf's code under the line limit, then run pr-tree run checks",
  checks: "run pr-tree run checks on the last commit, and fix what fails",
  smoke: "run pr-tree run smoke on the last commit, and fix what fails",
  simplify: "register its findings with pr-tree findings simplify <file>",
  review: "register its findings with pr-tree findings review <file>",
}

/**
 * @param {import("./computeState.mjs").StepState} step a step the gate waits for
 * @returns {string}
 */
function findWayToGetStepDone(step) {
  if (step.id !== "code") return WAY_TO_GET_STEP_DONE[step.id]
  const {
    zone,
    acceptedLines,
    acceptedLineKind,
    linesComparedWithAcceptance,
    isWithinAcceptedSize,
  } = /** @type {Partial<import("./steps/code.mjs").CodeFacts>} */ (step.facts)
  if (zone !== "over-limit" || isWithinAcceptedSize !== false)
    return WAY_TO_GET_STEP_DONE.code
  const acceptedSize = describeAcceptedSize(
    Number(acceptedLines),
    acceptedLineKind,
  )
  return `the developer's acceptance covered ${acceptedSize} over the limit, and the leaf is now at ${linesComparedWithAcceptance}: bring it back to ${acceptedSize} or fewer, or ask the developer again and record their words with pr-tree lines --accepted "<their words>"`
}

/**
 * @param {import("./computeState.mjs").LeafChecklist} leaf
 * @param {Record<string, string>} stepLabels per step id
 * @param {object} worktreeFacts
 * @param {boolean} worktreeFacts.hasUncommittedEdit whether a tracked file of the
 *   worktree is modified
 * @param {{ subject: string }[]} worktreeFacts.commitsNoReviewSaw
 * @returns {string[]} one entry per step of the leaf that comes before the PR and is not
 *   done, one for commits no review saw, one for an edit the PR would not hold; [] when
 *   the gate is open
 */
export const listWhatGateWaitsFor = (
  leaf,
  stepLabels,
  { hasUncommittedEdit, commitsNoReviewSaw },
) =>
  keepProblems([
    ...leaf.steps.map(
      (step, stepIndex) =>
        Object.hasOwn(WAY_TO_GET_STEP_DONE, step.id) &&
        step.state !== "done" &&
        step.state !== "not-applicable" &&
        `${describeStep(step, stepIndex + 1, stepLabels[step.id])}. To do: ${findWayToGetStepDone(step)}.`,
    ),
    commitsNoReviewSaw.length > 0 &&
      `${commitsNoReviewSaw.length} commit(s) came after the last reviewed one and are no kept finding's commit, so no review saw them: ${commitsNoReviewSaw.map(({ subject }) => `"${subject}"`).join(", ")}. To do: run the review on the leaf's diff as it is now, and register its findings again.`,
    hasUncommittedEdit &&
      "A tracked file holds an edit that is not committed: the PR would not hold it. Commit it or discard it, then run again what is recorded for a commit: pr-tree run checks, and pr-tree run smoke when the leaf has a smoke step.",
  ])
