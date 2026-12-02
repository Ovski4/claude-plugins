// @ts-check
// pr-tree launch <leaf> [--story <story>]: prepares a leaf for its agent. It checks that
// the leaf may be launched now, creates its worktree on its own branch, gives it a free
// slot, writes its brief with what is only known now, and records the launch. Starting
// the agent is the orchestrator's act, with the brief as the agent's only context.
// With --end, --agent or --usage it notes something of the leaf's last launch instead:
// that it is ended because its agent will not report, the tool's reference to the
// agent, what the agent cost.
// With --follow-up "<what to do>" it takes up a leaf whose agent finished
// (launchFollowUp.mjs).
import fs from "node:fs"
import path from "node:path"
import { hashJsonValue } from "../lib/approval.mjs"
import { buildBrief, locateLeafWork } from "../lib/brief.mjs"
import { locateBriefsFolder } from "../lib/briefFiles.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import {
  addWorktree,
  fetchRemoteBranch,
  hasLocalBranch,
} from "../lib/gitFacts.mjs"
import { listLeavesOfState } from "../lib/computeState.mjs"
import { findFreeSlot, listLaunchProblems } from "../lib/launching.mjs"
import {
  appendLaunch,
  appendLaunchNote,
  readLaunches,
} from "../lib/launches.mjs"
import { findMainCheckout, openStoryPlan } from "../lib/mainCheckout.mjs"
import { launchFollowUp } from "./launchFollowUp.mjs"
import {
  listStoriesWithPlan,
  locatePlanFolder,
  readPlanIfUsable,
} from "../lib/plan.mjs"
import { joinOrNone } from "../lib/shape.mjs"

/**
 * @param {string} mainCheckout
 * @param {string} leafId
 * @returns {string} the one story of the clone whose plan has this leaf
 * @throws {CommandFailure} when no plan or several have it
 */
function findStoryOfLeaf(mainCheckout, leafId) {
  const stories = listStoriesWithPlan(mainCheckout).filter((story) =>
    readPlanIfUsable(locatePlanFolder(mainCheckout, story))?.leaves.some(
      (leaf) => leaf.id === leafId,
    ),
  )
  if (stories.length !== 1)
    throw new CommandFailure(
      stories.length
        ? `Several plans have a leaf "${leafId}": name the story with --story (${stories.join(", ")}).`
        : `No plan of this clone has a leaf "${leafId}".`,
      EXIT_CODE_NOT_USABLE,
    )
  return stories[0]
}

const USAGE_PATTERN = /^[a-z]+=\d+(,[a-z]+=\d+)*$/i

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
  const isAgentAtWork = () =>
    listLeavesOfState(readState()).some(
      (leaf) => leaf.id === leafId && leaf.launch.live,
    )
  failOnProblems(
    `Nothing is noted of the leaf ${leafId} of ${story}`,
    keepProblems([
      !lastLaunch && "it was never launched",
      lastLaunch !== undefined &&
        noted.end !== undefined &&
        !isAgentAtWork() &&
        "its launch cannot be ended: no agent is at work on it",
      noted.usage !== undefined &&
        !USAGE_PATTERN.test(noted.usage) &&
        `"${noted.usage}" is not what an agent cost: give names and whole numbers, as tokens=120302,seconds=346`,
    ]),
    EXIT_CODE_NOT_USABLE,
  )
  const usage =
    noted.usage === undefined
      ? undefined
      : Object.fromEntries(
          noted.usage.split(",").map((pair) => {
            const [name, amount] = pair.split("=")
            return [name, Number(amount)]
          }),
        )
  appendLaunchNote(planFolder, {
    leaf: leafId,
    launchAt: /** @type {import("../lib/launches.mjs").Launch} */ (lastLaunch)
      .at,
    at: new Date().toISOString(),
    endReason: noted.end,
    agent: noted.agent,
    usage,
  })
  return keepProblems([
    noted.end !== undefined &&
      `The launch of the leaf ${leafId} is ended: ${noted.end}. Its slot is free; the leaf keeps what its agent recorded.`,
    noted.agent !== undefined &&
      `The agent of the leaf ${leafId} is ${noted.agent}.`,
    usage !== undefined &&
      `The agent of the leaf ${leafId} cost ${Object.entries(usage)
        .map(([name, amount]) => `${amount} ${name}`)
        .join(", ")}.`,
  ])
}

/** @type {import("../cli.mjs").Command} */
export const launchCommand = {
  usage:
    'pr-tree launch <leaf> [--story <story>] [--follow-up "<what to do>"] [--end "<reason>"] [--agent <its reference>] [--usage <name>=<number>,…]',
  argumentCount: 1,
  options: ["story", "follow-up", "end", "agent", "usage"],
  run([leafId], { currentFolder, print, options }) {
    const story =
      options.story ?? findStoryOfLeaf(findMainCheckout(currentFolder), leafId)
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const leaf = plan.leaves.find((each) => each.id === leafId)
    if (!leaf)
      throw new CommandFailure(
        `The plan of ${story} has no leaf "${leafId}". Its leaves: ${joinOrNone(plan.leaves.map((each) => each.id))}.`,
        EXIT_CODE_NOT_USABLE,
      )
    const readState = () =>
      readStateOfPlan({ mainCheckout, planFolder, plan, settings })
    const { end, agent, usage } = options
    if (end !== undefined || agent !== undefined || usage !== undefined)
      return print(
        noteLastLaunch({
          story,
          leafId,
          planFolder,
          readState,
          noted: { end, agent, usage },
        }).join("\n"),
      )
    const state = readState()
    if (options["follow-up"] !== undefined)
      return print(
        launchFollowUp({
          story,
          mainCheckout,
          planFolder,
          plan,
          leaf,
          state,
          whatToDo: options["follow-up"],
        }).join("\n"),
      )
    const work = locateLeafWork({ plan, leaf, settings, mainCheckout })
    const cannotLaunch = `The leaf ${leafId} of ${story} cannot be launched now`
    failOnProblems(
      cannotLaunch,
      listLaunchProblems({ plan, leaf, state, kind: "first-run" }),
      EXIT_CODE_NOT_USABLE,
    )
    // What the leaf starts from: the branch of the leaf it is stacked on, which this
    // clone has since that leaf was launched here, or its target branch on the remote.
    const isBaseThere = work.parentLeaf
      ? hasLocalBranch(mainCheckout, work.base)
      : fetchRemoteBranch(mainCheckout, work.targetBranch)
    failOnProblems(
      cannotLaunch,
      keepProblems([
        !isBaseThere &&
          (work.parentLeaf
            ? `this clone has no branch ${work.base}, the one of the leaf ${work.parentLeaf.id} it is stacked on`
            : `the remote has no branch ${work.targetBranch}: run pr-tree branch ${story} first`),
        fs.existsSync(work.worktree) &&
          `the folder of its worktree exists already: ${work.worktree}`,
        hasLocalBranch(mainCheckout, work.branch) &&
          `this clone has a branch ${work.branch} already`,
      ]),
      EXIT_CODE_NOT_USABLE,
    )

    const slot = findFreeSlot(state)
    addWorktree(mainCheckout, work.worktree, work.branch, work.base)
    const brief = buildBrief({
      plan,
      leaf,
      settings,
      mainCheckout,
      briefFixed: readBriefFixed(mainCheckout),
      slot,
    })
    const briefFile = path.join(locateBriefsFolder(planFolder), `${leafId}.md`)
    fs.mkdirSync(path.dirname(briefFile), { recursive: true })
    fs.writeFileSync(briefFile, brief)
    appendLaunch(planFolder, {
      leaf: leafId,
      at: new Date().toISOString(),
      slot,
      briefHash: hashJsonValue(brief),
      kind: "first-run",
      branch: work.branch,
      worktree: work.worktree,
      base: work.base,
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
