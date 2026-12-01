// @ts-check
// Step "ci": the checks GitHub ran on the last commit of the leaf's pull request.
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
 * Failed when a check failed. Else running while one runs. Else cancelled when one was
 * cancelled: nothing failed, the run is to start again, which is no failure of the
 * leaf. Else done. Undecided before any check exists on the commit.
 * Facts: CiFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateCi({ pr }) {
  if (!pr || pr.checks.length === 0) return UNDECIDED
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
  const state = facts.failed.length
    ? "failed"
    : facts.running.length
      ? "running"
      : facts.cancelled.length
        ? "cancelled"
        : "done"
  return { state, at: null, facts }
}
