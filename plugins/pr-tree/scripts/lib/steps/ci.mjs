// @ts-check
// Step "ci": the checks GitHub ran on the last commit of a pull request, a leaf's or the
// one that takes a feature branch to the main branch.
// TODO: the versions a leaf changes in the lockfile for another package are not read
// yet, so the jobs that cover that package are not looked for: it needs the lockfile's
// format and each package's `ciJobs` in the settings.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {object} CiFacts the names of the checks of the pull request's last commit,
 *   by result
 * @property {string[]} passed
 * @property {string[]} skipped left out by their own conditions: they count as passed
 * @property {string[]} running
 * @property {string[]} cancelled stopped before their end, with no failure of their own
 * @property {string[]} failed
 */

/**
 * The states of the step that hold the merge of a pull request: checks still running, a
 * failure, or a cancelled run the orchestrator starts again. A pull request without any
 * check is not held: the step then shows among the steps not done.
 * @type {readonly string[]}
 */
export const CI_STATES_THAT_HOLD_THE_MERGE = ["running", "failed", "cancelled"]

/**
 * Failed when a check failed. Else running while one runs. Else cancelled when one was
 * cancelled: nothing failed, the run is to start again, which is no failure of the
 * leaf. Else done. Undecided, with empty lists, while the commit has no check.
 * Facts: CiFacts.
 * @param {import("../githubFacts.mjs").PrFacts | null} pr
 * @returns {import("./stepOutcome.mjs").StepOutcome}
 */
export function evaluateChecksOfPullRequest(pr) {
  if (!pr) return UNDECIDED
  /** @param {import("../githubFacts.mjs").CheckResult} result */
  const namesOfChecks = (result) =>
    pr.checks.filter((check) => check.result === result).map(({ name }) => name)
  /** @type {CiFacts} */
  const facts = {
    passed: namesOfChecks("passed"),
    skipped: namesOfChecks("skipped"),
    running: namesOfChecks("running"),
    cancelled: namesOfChecks("cancelled"),
    failed: namesOfChecks("failed"),
  }
  if (pr.checks.length === 0) return { state: null, at: null, facts }
  const state = facts.failed.length
    ? "failed"
    : facts.running.length
      ? "running"
      : facts.cancelled.length
        ? "cancelled"
        : "done"
  return { state, at: null, facts }
}

/** @type {import("./stepOutcome.mjs").StepRule} */
export const evaluateCi = ({ pr }) => evaluateChecksOfPullRequest(pr)
