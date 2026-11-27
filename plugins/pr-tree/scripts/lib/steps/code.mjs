// @ts-check
// Step "code": the leaf's commits, and its size against the plan's target and limit.
import { countLeafLines, findSizeZone } from "../countLeafLines.mjs"
import { findLastCommandRun } from "../runs.mjs"
import { evaluateSetup } from "./setup.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * The leaf's size and where it stands: the lines the agent declares as only moved
 * (attested, in its report) are taken off before the size is compared with the target
 * and the limit, since Git shows a moved line as an added one.
 * @param {import("../leafFacts.mjs").LeafFacts & { git: import("../gitFacts.mjs").LeafGitFacts }} leafFacts
 * @param {import("./stepOutcome.mjs").StepContext} context
 */
export function measureLeaf({ git, report }, { planSettings, excludedGlobs }) {
  const { count } = countLeafLines(git.changedFiles, excludedGlobs)
  const movedLines = report?.report.movedLines ?? 0
  return {
    lines: count,
    movedLines,
    zone: findSizeZone(count - movedLines, planSettings),
  }
}

/**
 * Failed when the size is over the limit. Done when the leaf has a commit, is not over
 * the limit, and the checks were run on one of its commits. Running from the moment the
 * setup is done, while an agent is at work.
 * Facts: `commits`, `lines`, `movedLines`, `zone`, `target`, `limit`, `excluded`.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateCode(leafFacts, context) {
  const { git, runs } = leafFacts
  if (!git) return UNDECIDED
  const size = measureLeaf({ ...leafFacts, git }, context)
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
