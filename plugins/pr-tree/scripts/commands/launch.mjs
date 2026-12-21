// @ts-check
// pr-tree launch <leaf> [--story <story>]: prepares a leaf for its agent. It checks that
// the leaf may be launched now (GitHub is asked at once about a needed leaf that the
// last poll did not see merged), creates its worktree on its own branch, gives it a free
// slot, writes its brief with what is only known now, and records the launch. Starting
// the agent is the orchestrator's act, with the brief as the agent's only context.
// With --end, --agent or --usage it notes something of the leaf's last launch instead:
// that it is ended because its agent will not report and no check of the orchestrator
// ends it (`pr-tree check` ends a follow-up whose work it accepts), the tool's reference
// to the agent, what the agent cost.
// With --follow-up "<what to do>" it takes up a leaf whose agent finished
// (launchFollowUp.mjs).
import fs from "node:fs"
import { buildBrief, locateLeafWork } from "../lib/brief.mjs"
import { listLaterDecisionsOfLeaf } from "../lib/laterDecisions.mjs"
import { locateBriefFile } from "../lib/briefFiles.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import { readStandingRules } from "../lib/settings.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import {
  addWorktree,
  findRemoteBranch,
  hasLocalBranch,
} from "../lib/gitFacts.mjs"
import { findLeafState } from "../lib/computeState.mjs"
import {
  findFreeSlot,
  listLaunchProblems,
  recordLaunch,
} from "../lib/launching.mjs"
import {
  appendLaunchNote,
  describeLaunchNote,
  readAgentUsage,
  readLaunches,
} from "../lib/launches.mjs"
import { openLeafOfPlan } from "../lib/mainCheckout.mjs"
import {
  describeMergesNotAskedAgain,
  readStateOnceNeededMergesAreAsked,
} from "../lib/neededMerges.mjs"
import { readApprovedPlan } from "../lib/planRender.mjs"
import { launchFollowUp } from "./launchFollowUp.mjs"
import { replaceStoppedAgent } from "./launchReplacement.mjs"
import { listAnswersForBriefOf, readQuestions } from "../lib/questions.mjs"

/**
 * Notes what is learnt of the leaf's last launch after it was recorded.
 * @param {object} input
 * @param {string} input.story
 * @param {string} input.leafId
 * @param {string} input.planFolder
 * @param {() => import("../lib/computeState.mjs").State} input.readState
 * @param {{ end?: string, agent?: string, usage?: string }} input.noted as the command
 *   line gives it
 * @returns {string[]} what was noted, one line each
 */
function noteLastLaunch({ story, leafId, planFolder, readState, noted }) {
  const lastLaunch = readLaunches(planFolder).findLast(
    (launch) => launch.leaf === leafId,
  )
  const isAgentAtWork = () => findLeafState(readState(), leafId).launch.live
  /** @param {string | undefined} words */
  const isBlank = (words) => words !== undefined && words.trim() === ""
  const { usage, problem: usageProblem } =
    noted.usage === undefined
      ? { usage: undefined, problem: null }
      : readAgentUsage(noted.usage)
  failOnProblems(
    `Nothing is noted of the leaf ${leafId} of ${story}`,
    keepProblems([
      !lastLaunch && "it was never launched",
      isBlank(noted.end) && "the reason its launch is ended for is empty",
      isBlank(noted.agent) && "the reference of its agent is empty",
      lastLaunch !== undefined &&
        noted.end !== undefined &&
        !isBlank(noted.end) &&
        !isAgentAtWork() &&
        "its launch cannot be ended: no agent is at work on it",
      usageProblem,
    ]),
    EXIT_CODE_NOT_USABLE,
  )
  const whatIsNoted = {
    endReason: noted.end,
    agent: noted.agent,
    usage: usage ?? undefined,
  }
  appendLaunchNote(planFolder, {
    leaf: leafId,
    launchAt: /** @type {import("../lib/launches.mjs").Launch} */ (lastLaunch)
      .at,
    at: new Date().toISOString(),
    ...whatIsNoted,
  })
  return describeLaunchNote(leafId, whatIsNoted)
}

/** @type {import("../cli.mjs").Command} */
export const launchCommand = {
  usage:
    'pr-tree launch <leaf> [--story <story>] [--follow-up "<what to do>" [--question <id>]] [--replace-agent "<why its agent stopped>"] [--end "<reason>"] [--agent <its reference>] [--usage <name>=<number>,…]',
  argumentCount: 1,
  options: [
    "story",
    "follow-up",
    "question",
    "replace-agent",
    "end",
    "agent",
    "usage",
  ],
  run([leafId], { currentFolder, homeFolder, print, options }) {
    const { story, mainCheckout, settings, planFolder, plan, leaf } =
      openLeafOfPlan(currentFolder, leafId, options.story)
    const readState = () =>
      readStateOfPlan({
        mainCheckout,
        planFolder,
        plan,
        settings,
        homeFolder,
      })
    const { end, agent, usage } = options
    const whatFollowUpDoes = options["follow-up"]
    const whyAgentStopped = options["replace-agent"]
    const isNoting =
      end !== undefined || agent !== undefined || usage !== undefined
    if (isNoting && whatFollowUpDoes !== undefined)
      throw new CommandFailure(
        "A follow-up is launched by a command of its own: --follow-up goes without --end, --agent and --usage.",
        EXIT_CODE_NOT_USABLE,
      )
    if (
      whyAgentStopped !== undefined &&
      (isNoting ||
        whatFollowUpDoes !== undefined ||
        options.question !== undefined)
    )
      throw new CommandFailure(
        "A stopped agent is replaced by a command of its own: --replace-agent goes without --follow-up, --question, --end, --agent and --usage.",
        EXIT_CODE_NOT_USABLE,
      )
    if (isNoting)
      return print(
        noteLastLaunch({
          story,
          leafId,
          planFolder,
          readState,
          noted: { end, agent, usage },
        }).join("\n"),
      )
    const stateAsLastPolled = readState()
    if (whyAgentStopped !== undefined)
      return print(
        replaceStoppedAgent({
          story,
          planFolder,
          plan,
          leaf,
          settings,
          state: stateAsLastPolled,
          whyAgentStopped,
        }).join("\n"),
      )
    if (whatFollowUpDoes !== undefined)
      return print(
        launchFollowUp({
          story,
          mainCheckout,
          planFolder,
          plan,
          leaf,
          settings,
          state: stateAsLastPolled,
          whatToDo: whatFollowUpDoes,
          questionId: options.question,
        }).join("\n"),
      )

    const cannotLaunchHeading = `The leaf ${leafId} of ${story} cannot be launched now`
    const { state, githubFailure } = readStateOnceNeededMergesAreAsked({
      mainCheckout,
      planFolder,
      state: stateAsLastPolled,
      leafIds: [leafId],
      readState,
    })
    failOnProblems(
      cannotLaunchHeading,
      [
        ...listLaunchProblems({ plan, leaf, state, kind: "first-run" }),
        ...(githubFailure === null
          ? []
          : [describeMergesNotAskedAgain(githubFailure)]),
      ],
      EXIT_CODE_NOT_USABLE,
    )
    // A leaf planned as stacked whose parent's pull request is merged meanwhile starts
    // from its target branch, as any other leaf.
    const stackedOnAtLaunch =
      leaf.stackedOn === undefined
        ? undefined
        : {
            isMerged: findLeafState(state, leaf.stackedOn).status === "merged",
            branch: findLeafState(state, leaf.stackedOn).launch.branch,
          }
    const work = locateLeafWork({
      plan,
      leaf,
      settings,
      mainCheckout,
      stackedOnAtLaunch,
    })
    const targetOnRemote = work.parentLeaf
      ? null
      : findRemoteBranch(mainCheckout, work.targetBranch)
    failOnProblems(
      cannotLaunchHeading,
      keepProblems([
        work.parentLeaf !== undefined &&
          !hasLocalBranch(mainCheckout, work.base) &&
          `this clone has no branch ${work.base}, the one of the leaf ${work.parentLeaf.id} it is stacked on`,
        targetOnRemote === "missing" &&
          `the remote has no branch ${work.targetBranch}: run pr-tree branch ${story} first`,
        targetOnRemote === "unreachable" &&
          `the remote did not answer, so its branch ${work.targetBranch} could not be read`,
        fs.existsSync(work.worktree) &&
          `the folder of its worktree exists already: ${work.worktree}`,
        hasLocalBranch(mainCheckout, work.branch) &&
          `this clone has a branch ${work.branch} already`,
      ]),
      EXIT_CODE_NOT_USABLE,
    )

    const slot = findFreeSlot(state)
    // The brief is built before anything is created: a fixed text that is refused must
    // not leave a worktree behind, which would keep the leaf from being launched.
    const brief = buildBrief({
      plan,
      leaf,
      settings,
      mainCheckout,
      briefFixed: readBriefFixed(mainCheckout),
      approvedPlan: readApprovedPlan(planFolder),
      standingRules: readStandingRules(mainCheckout, homeFolder),
      slot,
      stackedOnAtLaunch,
      answersToCarry: listAnswersForBriefOf(readQuestions(planFolder), leafId),
      laterDecisions: listLaterDecisionsOfLeaf(planFolder, leafId),
    })
    const briefFile = locateBriefFile(planFolder, leafId)
    addWorktree(mainCheckout, work.worktree, work.branch, work.base)
    recordLaunch({
      planFolder,
      briefFile,
      brief,
      launch: {
        leaf: leafId,
        slot,
        kind: "first-run",
        branch: work.branch,
        worktree: work.worktree,
        base: work.base,
      },
    })
    print(
      [
        `The leaf ${leafId} is launched in slot ${slot}: worktree ${work.worktree}, branch ${work.branch} created from ${work.base}.`,
        `Its brief: ${briefFile}`,
        "Next: start its agent now, in that worktree, with the brief as its only context.",
      ].join("\n"),
    )
  },
}
