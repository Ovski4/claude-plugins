// @ts-check
// pr-tree check <leaf> [--story <story>] [--file <path>]: the orchestrator's check of a
// leaf whose agent reported. Without --file it prints what to look at; with --file it
// checks the check.json the orchestrator wrote and keeps it as the proof of the step.
import path from "node:path"
import {
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { refreshPullRequestOrFail } from "../lib/githubCache.mjs"
import { readFileToRegister } from "../lib/jsonFiles.mjs"
import { findBranchOfLaunchedLeaf, readLaunches } from "../lib/launches.mjs"
import { readLeafFacts } from "../lib/leafFacts.mjs"
import { openLeafOfPlan } from "../lib/mainCheckout.mjs"
import {
  acceptCheck,
  checkCheckText,
  describeWhatToCheck,
} from "../lib/orchestratorCheck.mjs"
import { locateLeafFolder } from "../lib/plan.mjs"
import { readQuestions } from "../lib/questions.mjs"

/** @type {import("../cli.mjs").Command} */
export const checkCommand = {
  usage: "pr-tree check <leaf> [--story <story>] [--file <check.json>]",
  argumentCount: 1,
  options: ["story", "file"],
  run([leafId], { currentFolder, print, options }) {
    const { story, mainCheckout, planFolder, leaf } = openLeafOfPlan(
      currentFolder,
      leafId,
      options.story,
    )
    const launches = readLaunches(planFolder)
    const branch = findBranchOfLaunchedLeaf(launches, leafId)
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
          `Next: write check.json ({ "head": "${leafToCheck.pr.headCommit}", "riskyDiffsRead": [each existing file read], "drawingDepartures": "none" or [{ "what", "questionId" }], "note"? }), then run pr-tree check ${leafId} --file <path>.`,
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
    acceptCheck(locateLeafFolder(planFolder, leafId), fileText)
    print(
      `Check accepted for the leaf ${leafId}, at ${leafToCheck.pr.headCommit}. A commit that reaches its pull request asks for a new check.`,
    )
  },
}
