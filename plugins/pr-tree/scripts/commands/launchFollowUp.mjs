// @ts-check
// The follow-up of pr-tree launch: an agent takes up a leaf whose agent finished, to
// apply an answer of the developer or a change they asked for. It works in the leaf's
// worktree, on its branch, from a short brief; a pull request that was ready is made a
// draft again, so that its review is asked again once the follow-up reports.
import fs from "node:fs"
import path from "node:path"
import { hashJsonValue } from "../lib/approval.mjs"
import { locateBriefsFolder } from "../lib/briefFiles.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { listLeavesOfState } from "../lib/computeState.mjs"
import { convertPullRequestToDraft } from "../lib/githubFacts.mjs"
import { locateLeafFolder } from "../lib/plan.mjs"
import { appendLaunch, readLaunches } from "../lib/launches.mjs"
import { findFreeSlot, listLaunchProblems } from "../lib/launching.mjs"

/**
 * @param {object} input
 * @param {string} input.story
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {import("../lib/plan.mjs").Plan} input.plan
 * @param {import("../lib/plan.mjs").Leaf} input.leaf
 * @param {import("../lib/computeState.mjs").State} input.state the state of the plan, now
 * @param {string} input.whatToDo what the follow-up is for, in the orchestrator's words
 * @returns {string[]} what was done, then what to do next, one line each
 * @throws {CommandFailure} when the leaf cannot be taken up now, or GitHub refuses
 */
export function launchFollowUp({
  story,
  mainCheckout,
  planFolder,
  plan,
  leaf,
  state,
  whatToDo,
}) {
  const launchesOfLeaf = readLaunches(planFolder).filter(
    (launch) => launch.leaf === leaf.id,
  )
  const lastLaunch = launchesOfLeaf.at(-1)
  failOnProblems(
    `The leaf ${leaf.id} of ${story} cannot be taken up now`,
    [
      ...listLaunchProblems({ plan, leaf, state, kind: "follow-up" }),
      ...(lastLaunch && !fs.existsSync(lastLaunch.worktree)
        ? [`its worktree is gone: ${lastLaunch.worktree}`]
        : []),
    ],
    EXIT_CODE_NOT_USABLE,
  )
  const { branch, worktree, base } =
    /** @type {import("../lib/launches.mjs").Launch} */ (lastLaunch)
  const pullRequest =
    /** @type {import("../lib/computeState.mjs").LeafState} */ (
      listLeavesOfState(state).find((each) => each.id === leaf.id)
    ).pr
  const isMadeDraftAgain = pullRequest?.state === "open" && !pullRequest.isDraft
  if (isMadeDraftAgain)
    try {
      convertPullRequestToDraft(mainCheckout, pullRequest.number)
    } catch (error) {
      throw new CommandFailure(
        `The pull request #${pullRequest.number} could not be made a draft again: ${/** @type {Error} */ (error).message}. Nothing was launched: run the command again.`,
        EXIT_CODE_NOT_USABLE,
      )
    }

  const slot = findFreeSlot(state)
  const brief = [
    `You take up the leaf ${leaf.id} « ${leaf.title} » of the story ${story}, whose agent finished. Its pull request: ${pullRequest?.url ?? "none yet"}.`,
    "",
    "## What to do",
    "",
    whatToDo,
    "",
    "## Where",
    "",
    `- Worktree: \`${worktree}\`, branch \`${branch}\`. Work ONLY there. You are the agent of slot ${slot}.`,
    `- The brief the leaf's first agent received holds the rules, which hold for you too. Read it first: \`${path.join(locateBriefsFolder(planFolder), `${leaf.id}.md`)}\`.`,
    "",
    "## Steps",
    "",
    "1. One commit per change, then push.",
    "2. `pr-tree run checks`, then `pr-tree gate`.",
    "3. Reply in the PR threads you settle, and resolve them.",
    "4. Write your report and register it with `pr-tree report <file>`: it is your last act.",
    "",
  ].join("\n")
  const briefFile = path.join(
    locateLeafFolder(planFolder, leaf.id),
    `follow-up-${launchesOfLeaf.length}.md`,
  )
  fs.mkdirSync(path.dirname(briefFile), { recursive: true })
  fs.writeFileSync(briefFile, brief)
  appendLaunch(planFolder, {
    leaf: leaf.id,
    at: new Date().toISOString(),
    slot,
    briefHash: hashJsonValue(brief),
    kind: "follow-up",
    branch,
    worktree,
    base,
  })
  return [
    `The leaf ${leaf.id} is taken up in slot ${slot}, in its worktree ${worktree}.`,
    ...(isMadeDraftAgain
      ? [
          `Its pull request #${pullRequest.number} is a draft again: its review is asked again once the follow-up reports.`,
        ]
      : []),
    `Its brief: ${briefFile}`,
    "Next: start an agent now, in that worktree, with this brief as its only context; or resume the leaf's own agent with it, when the tool can.",
  ]
}
