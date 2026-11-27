// @ts-check
// Step "setup": the worktree is prepared by the commands the settings give for the
// leaf's package, run by `pr-tree run setup`.
import {
  describeCommandRun,
  findFailedCommand,
  findLastCommandRun,
} from "../runs.mjs"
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
  return {
    state: findFailedCommand(lastRun) ? "failed" : "done",
    at: lastRun.endedAt,
    facts: describeCommandRun(lastRun),
  }
}
