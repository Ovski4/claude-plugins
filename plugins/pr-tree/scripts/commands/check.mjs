// @ts-check
// pr-tree check <leaf> [--story <story>] [--file <path> [--usage <name>=<number>,…]]:
// the orchestrator's check of a leaf whose agent reported. Without --file it prints what
// to look at; with --file it checks the check.json the orchestrator wrote and keeps it
// as the proof of the step. A check accepted while a follow-up is at work on the leaf
// ends that launch: the work the follow-up was for is pushed and read, so nothing is
// left for its agent, whether it reports or not. --usage notes what the leaf's last
// agent cost, as `pr-tree launch --usage` does.
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { findLeafState } from "../lib/computeState.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { refreshPullRequestOrFail } from "../lib/githubCache.mjs"
import { readFileToRegister } from "../lib/jsonFiles.mjs"
import {
  appendLaunchNote,
  describeLaunchNote,
  findLastLaunchOfLeaf,
  readAgentUsage,
  readLaunches,
} from "../lib/launches.mjs"
import { readLeafFacts } from "../lib/leafFacts.mjs"
import { openLeafOfPlan } from "../lib/mainCheckout.mjs"
import {
  acceptCheck,
  checkCheckText,
  describeWhatToCheck,
} from "../lib/orchestratorCheck.mjs"
import { locateLeafFolder } from "../lib/plan.mjs"
import { readQuestions } from "../lib/questions.mjs"

// As Git shortens a commit: enough to find it in the pull request.
const COMMIT_LENGTH_IN_END_REASON = 7

/** @type {import("../cli.mjs").Command} */
export const checkCommand = {
  usage:
    "pr-tree check <leaf> [--story <story>] [--file <check.json> [--usage <name>=<number>,…]]",
  argumentCount: 1,
  options: ["story", "file", "usage"],
  run([leafId], { currentFolder, homeFolder, print, options }) {
    const { story, mainCheckout, settings, planFolder, plan, leaf } =
      openLeafOfPlan(currentFolder, leafId, options.story)
    const { usage: agentUsage, problem: usageProblem } =
      options.usage === undefined
        ? { usage: undefined, problem: null }
        : readAgentUsage(options.usage)
    const usageRefusal =
      options.usage !== undefined && options.file === undefined
        ? "--usage goes with --file: what the leaf's agent cost is noted when its check is registered"
        : usageProblem
    if (usageRefusal !== null)
      throw new CommandFailure(`${usageRefusal}.`, EXIT_CODE_NOT_USABLE)
    const launches = readLaunches(planFolder)
    const lastLaunch = findLastLaunchOfLeaf(launches, leafId)
    const branch = lastLaunch?.branch
    // GitHub is asked now: the check is of the pull request as it is.
    const prOfBranch =
      branch === undefined
        ? {}
        : {
            [branch]: refreshPullRequestOrFail(
              { mainCheckout, planFolder, branch },
              (reason) =>
                `GitHub could not be read, so the leaf's pull request cannot be checked: ${reason}. Run the command again.`,
            ),
          }
    const { git, pr, report, questions } = readLeafFacts(
      mainCheckout,
      planFolder,
      leafId,
      launches,
      readQuestions(planFolder),
      prOfBranch,
    )
    failOnProblems(
      `The leaf ${leafId} of ${story} cannot be checked now`,
      keepProblems([
        branch === undefined && "it was never launched",
        branch !== undefined && !report && "its agent has not reported",
        branch !== undefined && !pr && "its branch has no pull request",
        branch !== undefined && !git && "its branch is gone from this clone",
        // The files and the diffs to read are those of this clone's branch: they are
        // the pull request's only when both are at the same commit.
        git &&
          pr &&
          git.head !== pr.headCommit &&
          `its branch is at ${git.head} in this clone and its pull request at ${pr.headCommit}: bring both to the same commit (git pull or git push in its worktree)`,
      ]),
      EXIT_CODE_NOT_USABLE,
    )
    const leafToCheck =
      /** @type {import("../lib/orchestratorCheck.mjs").LeafToCheck} */ ({
        git,
        pr,
        report: report?.report,
        questions,
      })
    if (options.file === undefined)
      return print(
        [
          `What to check of the leaf ${leafId} « ${leaf.title} », beside its report:`,
          ...describeWhatToCheck(leafToCheck, mainCheckout),
          `Next: write check.json ({ "head": "${leafToCheck.pr.headCommit}", "riskyDiffsRead": [each existing file read], "drawingDepartures": "none" or [{ "what", "questionId" }], "note"? }), then run pr-tree check ${leafId} --file <path>. Accepted, it ends a follow-up at work on the leaf; add --usage tokens=<number>,seconds=<number> to note what the agent cost.`,
        ].join("\n"),
      )
    const fileText = readFileToRegister(
      path.resolve(currentFolder, options.file),
    )
    failOnProblems(
      `${options.file} is refused`,
      checkCheckText(fileText, {
        ...leafToCheck,
        hasDesign: leaf.kind === "ui",
      }),
      EXIT_CODE_RULE_BROKEN,
    )
    // Read before the check is kept, which changes nothing of it: a follow-up is at
    // work until its agent reports or its launch is ended.
    const isFollowUpAtWork =
      lastLaunch?.kind === "follow-up" &&
      findLeafState(
        readStateOfPlan({
          mainCheckout,
          planFolder,
          plan,
          settings,
          homeFolder,
        }),
        leafId,
      ).launch.live
    acceptCheck(locateLeafFolder(planFolder, leafId), fileText)
    const notedOfLastLaunch = {
      endReason: isFollowUpAtWork
        ? `follow-up checked at ${leafToCheck.pr.headCommit.slice(0, COMMIT_LENGTH_IN_END_REASON)}`
        : undefined,
      usage: agentUsage ?? undefined,
    }
    if (lastLaunch && (isFollowUpAtWork || agentUsage))
      appendLaunchNote(planFolder, {
        leaf: leafId,
        launchAt: lastLaunch.at,
        at: new Date().toISOString(),
        ...notedOfLastLaunch,
      })
    print(
      [
        `Check accepted for the leaf ${leafId}, at ${leafToCheck.pr.headCommit}. A commit that reaches its pull request asks for a new check.`,
        ...describeLaunchNote(leafId, notedOfLastLaunch),
      ].join("\n"),
    )
  },
}
