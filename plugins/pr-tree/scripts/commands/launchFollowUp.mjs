// @ts-check
// The follow-up of pr-tree launch: an agent takes up a leaf whose agent finished, to
// apply an answer of the developer or a change they asked for. It works in the leaf's
// worktree, on its branch, from a short brief; a pull request that was ready is made a
// draft again, so that its review is asked again once the follow-up's work is checked.
import fs from "node:fs"
import { buildFollowUpBrief, nameStepForTool } from "../lib/brief.mjs"
import {
  locateBriefFile,
  locateBriefOfLaterLaunch,
} from "../lib/briefFiles.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { findLeafState } from "../lib/computeState.mjs"
import { readAcceptedFindings } from "../lib/findings.mjs"
import { convertPullRequestToDraft } from "../lib/githubFacts.mjs"
import { listLaterDecisionsOfLeaf } from "../lib/laterDecisions.mjs"
import { readLaunches } from "../lib/launches.mjs"
import {
  findFreeSlot,
  listLaunchProblems,
  recordLaunch,
} from "../lib/launching.mjs"
import { locateLeafFolder } from "../lib/plan.mjs"
import { listStepIdsOfLeaf } from "../lib/stepCatalog.mjs"

/**
 * @param {object} input
 * @param {string} input.story
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {import("../lib/plan.mjs").Plan} input.plan
 * @param {import("../lib/plan.mjs").Leaf} input.leaf
 * @param {import("../lib/settings.mjs").Settings} input.settings
 * @param {import("../lib/computeState.mjs").State} input.state the state of the plan, now
 * @param {string} input.whatToDo what the follow-up is for, in the orchestrator's words
 * @param {string} [input.questionId] the question whose answer the follow-up applies
 * @returns {string[]} what was done, then what to do next, one line each
 * @throws {CommandFailure} when the leaf cannot be taken up now, or GitHub refuses
 */
export function launchFollowUp({
  story,
  mainCheckout,
  planFolder,
  plan,
  leaf,
  settings,
  state,
  whatToDo,
  questionId,
}) {
  const { launch, pr: pullRequest, questions } = findLeafState(state, leaf.id)
  const answeredQuestion =
    questions.find(
      (question) =>
        question.id === questionId && question.status === "answered",
    ) ?? null
  failOnProblems(
    `The leaf ${leaf.id} of ${story} cannot be taken up now`,
    keepProblems([
      ...listLaunchProblems({ plan, leaf, state, kind: "follow-up" }),
      whatToDo.trim() === "" && "what the follow-up is for is empty",
      questionId !== undefined &&
        !answeredQuestion &&
        `the leaf has no answered question "${questionId}" to apply`,
      launch.worktree !== null &&
        !fs.existsSync(launch.worktree) &&
        `its worktree is gone: ${launch.worktree}`,
    ]),
    EXIT_CODE_NOT_USABLE,
  )
  // A leaf that was launched has the three.
  const { branch, worktree, base } =
    /** @type {{ branch: string, worktree: string, base: string }} */ (launch)
  const slot = findFreeSlot(state)
  const launchesOfLeaf = readLaunches(planFolder).filter(
    (each) => each.leaf === leaf.id,
  )
  const launchCount = launchesOfLeaf.length
  const leafFolder = locateLeafFolder(planFolder, leaf.id)
  const briefFile = locateBriefOfLaterLaunch(
    planFolder,
    leaf.id,
    launchCount,
    "follow-up",
  )
  const reviewAcceptedBefore = listStepIdsOfLeaf(leaf, settings).includes(
    "review",
  )
    ? readAcceptedFindings(leafFolder, "review")
    : null
  const brief = buildFollowUpBrief({
    story: plan.story,
    leaf,
    settings,
    whatToDo,
    answeredQuestion,
    decidedAfterFirstBrief: listLaterDecisionsOfLeaf(
      planFolder,
      leaf.id,
      launchesOfLeaf[0].at,
    ),
    pullRequestUrl: pullRequest?.url ?? null,
    worktree,
    branch,
    slot,
    firstBriefFile: locateBriefFile(planFolder, leaf.id),
    reviewToAddTo: reviewAcceptedBefore && {
      nameInTool: nameStepForTool({ plan, settings }, "review"),
      endedOn: reviewAcceptedBefore.findingsFile.target.head,
    },
  })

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
  recordLaunch({
    planFolder,
    briefFile,
    brief,
    launch: { leaf: leaf.id, slot, kind: "follow-up", branch, worktree, base },
  })
  return [
    `The leaf ${leaf.id} is taken up in slot ${slot}, in its worktree ${worktree}.`,
    ...(isMadeDraftAgain
      ? [
          `Its pull request #${pullRequest.number} is a draft again: its review is asked again once the follow-up's work is checked.`,
        ]
      : []),
    `Its brief: ${briefFile}`,
    "Next: start a fresh agent now, in that worktree, with this brief as its only context.",
  ]
}
