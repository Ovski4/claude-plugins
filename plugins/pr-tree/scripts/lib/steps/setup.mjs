// @ts-check
// Step "setup": the worktree is prepared by the commands the settings give for the
// leaf's package, run by `pr-tree run setup`.
import { describeCommandRun, findLastCommandRun } from "../runs.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * Done when every command of the last run ended with code 0, skipped commands aside;
 * failed when one did not.
 * Facts: `commands`, `skippedCommands`, `seconds`, and `failedCommand` when it failed.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateSetup({ runs }) {
  const lastRun = findLastCommandRun(runs, "setup")
  if (!lastRun) return UNDECIDED
  const facts = describeCommandRun(lastRun)
  return {
    state: facts.failedCommand === undefined ? "done" : "failed",
    at: lastRun.endedAt,
    facts,
  }
}
