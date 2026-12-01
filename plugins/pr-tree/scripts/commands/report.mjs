// @ts-check
// pr-tree report <file>: checks the final report the agent wrote against what the
// scripts know by themselves, and keeps it as the proof of the step, or lists every rule
// it breaks. It is the agent's last act: an accepted report is answered with the leaf in
// five lines, composed by the script.
// TODO: an accepted report does not create its questions for the developer yet: the
// register of questions comes with the commands that answer and apply them.
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { computeLeafState } from "../lib/computeState.mjs"
import { countLeafLines } from "../lib/countLeafLines.mjs"
import { forgetGithubFacts } from "../lib/githubCache.mjs"
import { fetchPullRequestOfEachBranch } from "../lib/githubFacts.mjs"
import { readLeafFolderFacts } from "../lib/leafFacts.mjs"
import { findLeafPlace } from "../lib/leafPlace.mjs"
import { buildReportSummary } from "../lib/reportSummary.mjs"
import { FINDINGS_STEPS, readAcceptedFindings } from "../lib/findings.mjs"
import { readFileToRegister } from "../lib/jsonFiles.mjs"
import { readDeclaredMovedLines } from "../lib/movedLines.mjs"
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
    // GitHub is asked now, and not through what was last kept of it: the agent has just
    // opened the pull request.
    let pullRequest
    try {
      pullRequest = fetchPullRequestOfEachBranch(mainCheckout, [launch.branch])[
        launch.branch
      ]
    } catch (error) {
      throw new CommandFailure(
        `GitHub could not be read, so the report cannot be compared with the leaf's pull request: ${/** @type {Error} */ (error).message}. Run pr-tree report ${file} again.`,
        EXIT_CODE_NOT_USABLE,
      )
    }
    const stepIds = listStepIdsOfLeaf(leaf, settings)
    const fileText = readFileToRegister(path.resolve(currentFolder, file))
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
    // The pull request is new since GitHub was last read for the plan: what was kept of
    // that reading would hide it from the next `status` for the poll time.
    forgetGithubFacts(planFolder)
    const leafFacts = {
      ...readLeafFolderFacts(planFolder, leaf.id, launchesOfPlan),
      git,
      pr: pullRequest,
    }
    print(
      [
        `Report accepted for the leaf ${leaf.id}. It was your last act: stop here.`,
        ...buildReportSummary(
          computeLeafState(
            leaf,
            leafFacts,
            plan.settings,
            settings,
            findLeafPlace(plan, settings, { [leaf.id]: leafFacts }, leaf),
          ),
          /** @type {import("../lib/report.mjs").Report} */ (report),
        ),
      ].join("\n"),
    )
  },
}
