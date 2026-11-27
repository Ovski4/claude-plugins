// @ts-check
// pr-tree report <file>: checks the final report the agent wrote against what the
// scripts know by themselves, and keeps it as the proof of the step, or lists every rule
// it breaks. It is the agent's last act.
// TODO: an accepted report does not create its questions for the developer yet: the
// register of questions comes with the commands that answer and apply them.
import path from "node:path"
import {
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { countLeafLines } from "../lib/countLeafLines.mjs"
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
    const { settings, leaf, leafFolder, git } = openCurrentLeaf(currentFolder)
    const stepIds = listStepIdsOfLeaf(leaf, settings)
    const fileText = readFileToRegister(path.resolve(currentFolder, file))
    const { problems, report } = checkReportText(fileText, {
      leaf,
      changedFiles: git.changedFiles,
      lineCount: countLeafLines(git.changedFiles, settings.lineCap.excluded)
        .count,
      declaredMovedLines: readDeclaredMovedLines(leafFolder),
      acceptedFindings: Object.fromEntries(
        FINDINGS_STEPS.filter((step) => stepIds.includes(step)).map((step) => [
          step,
          readAcceptedFindings(leafFolder, step)?.findingsFile ?? null,
        ]),
      ),
    })
    failOnProblems(`${file} is refused`, problems, EXIT_CODE_RULE_BROKEN)
    acceptReport(leafFolder, fileText)
    const questionCount = /** @type {import("../lib/report.mjs").Report} */ (
      report
    ).questions.length
    print(
      `Report accepted for the leaf ${leaf.id}, with ${questionCount} question(s) for the developer. It was your last act: stop here.`,
    )
  },
}
