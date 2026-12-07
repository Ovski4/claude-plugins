// @ts-check
// Step "code": the leaf's commits, and its size against the plan's target and limit.
import { findLastCommandRun } from "../runs.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {import("../countLeafLines.mjs").LeafSize & { commits: number, target: number, limit: number, excluded: string[] }} CodeFacts
 * `commits`: the leaf's own commits. `target`, `limit`: the plan's. `excluded`: the
 * globs of the files left out of the size.
 */

/**
 * Failed when the size is over the limit, unless the developer accepted a size at least
 * as large. Done when the leaf has a commit, is not over the limit or was accepted, and
 * the checks were run on one of its commits, unless the repo turned the checks off.
 * Running from the moment the setup is done, while an agent is at work.
 * Facts: `commits`, `lines` (weighted), `rawLines`, `weightedShares`, `movedLines`,
 * `zone`, `target`, `limit`, `excluded`, and `acceptedLines`, `acceptedLineKind`,
 * `linesComparedWithAcceptance`, `acceptedWords`, `acceptedAt`, `isWithinAcceptedSize`
 * when the developer accepted a size over the limit.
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
  // A size GitHub gave counts the excluded files: it never fails the step.
  if (
    size.zone === "over-limit" &&
    !size.isWithinAcceptedSize &&
    size.countedOn === "branch"
  )
    return { state: "failed", at: null, facts }
  const checksRun = findLastCommandRun(runs, "checks")
  const wereChecksRunOnTheLeaf =
    !context.stepIds.includes("checks") ||
    git.commits.some((commit) => commit.sha === checksRun?.head)
  if (git.commits.length && wereChecksRunOnTheLeaf)
    return { state: "done", at: null, facts }
  const isSetupDone = context.stateOfEarlierSteps.setup === "done"
  return {
    state: isSetupDone && context.isLaunchLive ? "running" : null,
    at: null,
    facts,
  }
}
