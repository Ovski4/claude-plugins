// @ts-check
// pr-tree launch --replace-agent: a fresh agent goes on with a leaf whose agent stopped
// before it finished (stopped for a pause, gone with its session, dead). The stopped
// agent's launch is ended, and a new one of the same kind is recorded in its slot, its
// worktree and its branch, with a short brief written from what is recorded.
import fs from "node:fs"
import { buildReplacementBrief } from "../lib/brief.mjs"
import {
  locateBriefOfLaterLaunch,
  locateBriefOfWorkOfLastLaunch,
} from "../lib/briefFiles.mjs"
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { findLeafState } from "../lib/computeState.mjs"
import { listLaterDecisionsOfLeaf } from "../lib/laterDecisions.mjs"
import { appendLaunchNote, readLaunches } from "../lib/launches.mjs"
import { recordLaunch } from "../lib/launching.mjs"
import { describeStep } from "../lib/statusText.mjs"
import { listEnglishStepLabels } from "../lib/stepCatalog.mjs"

/**
 * @param {object} input
 * @param {string} input.story
 * @param {string} input.planFolder
 * @param {import("../lib/plan.mjs").Plan} input.plan
 * @param {import("../lib/plan.mjs").Leaf} input.leaf
 * @param {import("../lib/settings.mjs").Settings} input.settings
 * @param {import("../lib/computeState.mjs").State} input.state the state of the plan, now
 * @param {string} input.whyAgentStopped in the orchestrator's words
 * @returns {string[]} what was done, then what to do next, one line each
 * @throws {import("../lib/commandFailure.mjs").CommandFailure} when no agent is
 *   recorded at work on the leaf, or its worktree is gone
 */
export function replaceStoppedAgent({
  story,
  planFolder,
  plan,
  leaf,
  settings,
  state,
  whyAgentStopped,
}) {
  const leafState = findLeafState(state, leaf.id)
  const { launch, pr: pullRequest } = leafState
  failOnProblems(
    `The agent of the leaf ${leaf.id} of ${story} cannot be replaced now`,
    keepProblems([
      launch.since === null &&
        `the leaf was never launched: pr-tree launch ${leaf.id} starts it`,
      launch.since !== null &&
        !launch.live &&
        "no agent is recorded at work on the leaf: a leaf whose agent finished is taken up by a follow-up (--follow-up)",
      whyAgentStopped.trim() === "" && "why its agent stopped is empty",
      launch.worktree !== null &&
        !fs.existsSync(launch.worktree) &&
        `its worktree is gone: ${launch.worktree}`,
    ]),
    EXIT_CODE_NOT_USABLE,
  )
  const launchesOfLeaf = readLaunches(planFolder).filter(
    (each) => each.leaf === leaf.id,
  )
  // A leaf an agent is at work on has a last launch.
  const stoppedLaunch = /** @type {import("../lib/launches.mjs").Launch} */ (
    launchesOfLeaf.at(-1)
  )
  const { kind, slot, branch, worktree, base } = stoppedLaunch
  const stepLabels = listEnglishStepLabels(settings.steps)
  const briefFile = locateBriefOfLaterLaunch(
    planFolder,
    leaf.id,
    launchesOfLeaf.length,
    "replacement",
  )
  const brief = buildReplacementBrief({
    story: plan.story,
    leaf,
    settings,
    whyAgentStopped,
    briefOfWorkFile: locateBriefOfWorkOfLastLaunch(
      planFolder,
      leaf.id,
      launchesOfLeaf,
    ),
    stepsAsReadNow: leafState.steps.map((step, stepIndex) =>
      describeStep(step, stepIndex + 1, stepLabels[step.id]),
    ),
    decidedAfterFirstBrief: listLaterDecisionsOfLeaf(
      planFolder,
      leaf.id,
      launchesOfLeaf[0].at,
    ),
    pullRequestUrl: pullRequest?.url ?? null,
    worktree,
    branch,
    base,
    slot,
  })
  appendLaunchNote(planFolder, {
    leaf: leaf.id,
    launchAt: stoppedLaunch.at,
    at: new Date().toISOString(),
    endReason: `its agent stopped and was replaced: ${whyAgentStopped}`,
  })
  recordLaunch({
    planFolder,
    briefFile,
    brief,
    launch: {
      leaf: leaf.id,
      slot,
      kind,
      branch,
      worktree,
      base,
      replacesLaunchAt: stoppedLaunch.at,
    },
  })
  return [
    `The launch of the leaf ${leaf.id} whose agent stopped is ended: « ${whyAgentStopped} ».`,
    `A new launch goes on with its work in slot ${slot}, in its worktree ${worktree}.`,
    `Its brief: ${briefFile}`,
    "Next: start a fresh agent now, in that worktree, with this brief as its only context.",
  ]
}
