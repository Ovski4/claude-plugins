// @ts-check
// pr-tree report <file>: checks the final report the agent wrote against what the
// scripts know by themselves, and keeps it as the proof of the step, or lists every rule
// it breaks. It is the agent's last act: an accepted report is answered with the leaf in
// five lines, composed by the script.
// An accepted report opens its questions for the developer (questions.mjs).
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { computeLeafChecklist } from "../lib/computeState.mjs"
import { countLeafLines } from "../lib/countLeafLines.mjs"
import { refreshPullRequestOfBranch } from "../lib/githubCache.mjs"
import { GithubFailure } from "../lib/githubFacts.mjs"
import { readLeafFolderFacts } from "../lib/leafFacts.mjs"
import { findLeafPlace } from "../lib/leafPlace.mjs"
import { buildReportSummary } from "../lib/reportSummary.mjs"
import {
  findTargetBranchOfEachLeaf,
  findTargetBranches,
} from "../lib/targetBranches.mjs"
import { FINDINGS_STEPS, readAcceptedFindings } from "../lib/findings.mjs"
import { readFileToRegister } from "../lib/jsonFiles.mjs"
import { readDeclaredMovedLines } from "../lib/movedLines.mjs"
import { openQuestionsOfReport, readQuestions } from "../lib/questions.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { acceptReport, checkReportText } from "../lib/report.mjs"
import { listStepIdsOfLeaf } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const reportCommand = {
  usage: "pr-tree report <file>",
  argumentCount: 1,
  run([file], { currentFolder, print }) {
    const {
      mainCheckout,
      settings,
      plan,
      planFolder,
      leaf,
      leafFolder,
      launch,
      launchesOfPlan,
      git,
    } = openCurrentLeaf(currentFolder)
    const stepIds = listStepIdsOfLeaf(leaf, settings)
    const fileText = readFileToRegister(path.resolve(currentFolder, file))
    // GitHub is asked now, and not through what was last kept of it: the agent has just
    // opened the pull request. The answer is kept for the next `status`.
    let pullRequest
    try {
      pullRequest = refreshPullRequestOfBranch({
        mainCheckout,
        planFolder,
        branch: launch.branch,
      })
    } catch (error) {
      // A mistake of the code is not GitHub failing: it is not answered with "again".
      if (!(error instanceof GithubFailure)) throw error
      throw new CommandFailure(
        `GitHub could not be read, so the report cannot be compared with the leaf's pull request: ${error.message}. Run pr-tree report ${file} again.`,
        EXIT_CODE_NOT_USABLE,
      )
    }
    const { problems, report } = checkReportText(fileText, {
      leaf,
      changedFiles: git.changedFiles,
      lineCount: countLeafLines(git.changedFiles, settings.lineCap.excluded)
        .count,
      declaredMovedLines: readDeclaredMovedLines(leafFolder),
      pullRequestUrl: pullRequest?.url ?? null,
      acceptedFindings: Object.fromEntries(
        FINDINGS_STEPS.filter((step) => stepIds.includes(step)).map((step) => [
          step,
          readAcceptedFindings(leafFolder, step)?.findingsFile ?? null,
        ]),
      ),
    })
    failOnProblems(`${file} is refused`, problems, EXIT_CODE_RULE_BROKEN)
    acceptReport(leafFolder, fileText)
    openQuestionsOfReport(planFolder, {
      leafId: leaf.id,
      launchAt: launch.at,
      reportQuestions: /** @type {import("../lib/report.mjs").Report} */ (
        report
      ).questions,
      now: new Date().toISOString(),
    })
    const leafFacts = {
      ...readLeafFolderFacts(
        planFolder,
        leaf.id,
        launchesOfPlan,
        readQuestions(planFolder),
      ),
      git,
      pr: pullRequest,
    }
    print(
      [
        `Report accepted for the leaf ${leaf.id}. It was your last act: stop here.`,
        ...buildReportSummary(
          computeLeafChecklist(
            leaf,
            leafFacts,
            plan.settings,
            settings,
            // Which of the leaves it needs are merged is not asked: the summary
            // does not say it.
            findLeafPlace({
              leaf,
              plan,
              settings,
              targetOfLeaf: findTargetBranchOfEachLeaf(
                findTargetBranches(plan, settings),
              ),
              launchesOfPlan,
              mergedLeafIds: [],
            }),
          ),
          /** @type {import("../lib/report.mjs").Report} */ (report),
        ),
      ].join("\n"),
    )
  },
}
