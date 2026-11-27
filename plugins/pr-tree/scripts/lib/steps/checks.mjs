// @ts-check
// Step "checks": the commands the settings give for the leaf's package (tests, type
// check, lint), run by `pr-tree run checks`. They must pass on the branch's last commit:
// the commits a review adds after a first pass make it stale.
import { describeCommandRun, findLastCommandRun } from "../runs.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {import("../runs.mjs").CommandRunFacts & { head: string, commitsSince: number }} ChecksFacts
 * `head`: the commit the last run was on. `commitsSince`: the commits of the branch that
 * came after it.
 */

/**
 * Done when the last run passed on the branch's last commit; failed when it failed
 * there. Waiting, with `commitsSince`, when commits came after the last run, and when
 * every command of the run was skipped.
 * Facts: those of a command run, `head` (the commit it ran on) and `commitsSince`.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateChecks({ runs, git }) {
  const lastRun = findLastCommandRun(runs, "checks")
  if (!lastRun || !git) return UNDECIDED
  // A run on a commit that is no longer on the branch counts every commit as new.
  const commitsSince =
    git.commits.length -
    1 -
    git.commits.findIndex((commit) => commit.sha === lastRun.head)
  const facts = {
    ...describeCommandRun(lastRun),
    head: lastRun.head,
    commitsSince,
  }
  // A run whose every command was skipped checked nothing: a skipped command is not a pass.
  const didNoCommandRun =
    facts.commands.length === 0 && facts.skippedCommands.length > 0
  if (lastRun.head !== git.head || didNoCommandRun)
    return { state: "waiting", at: null, facts }
  return {
    state: facts.failedCommand === undefined ? "done" : "failed",
    at: lastRun.endedAt,
    facts,
  }
}
