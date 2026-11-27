// @ts-check
// Step "code": the leaf's commits, and its size against the plan's target and limit.
import { findLastCommandRun } from "../runs.mjs"
import { evaluateSetup } from "./setup.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * Failed when the size is over the limit. Done when the leaf has a commit, is not over
 * the limit, and the checks were run on one of its commits. Running from the moment the
 * setup is done, while an agent is at work.
 * Facts: `commits`, `lines`, `movedLines`, `zone`, `target`, `limit`, `excluded`.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateCode(leafFacts, context) {
  const { git, runs } = leafFacts
  const { size } = context
  if (!git || !size) return UNDECIDED
  const facts = {
    commits: git.commits.length,
    ...size,
    target: context.planSettings.lineTarget,
    limit: context.planSettings.lineLimit,
    excluded: context.excludedGlobs,
  }
  if (size.zone === "over-limit") return { state: "failed", at: null, facts }
  const checksRun = findLastCommandRun(runs, "checks")
  const wereChecksRunOnTheLeaf = git.commits.some(
    (commit) => commit.sha === checksRun?.head,
  )
  if (git.commits.length && wereChecksRunOnTheLeaf)
    return { state: "done", at: null, facts }
  const isSetupDone = evaluateSetup(leafFacts, context).state === "done"
  return {
    state: isSetupDone && context.isLaunchLive ? "running" : null,
    at: null,
    facts,
  }
}
