// @ts-check
// The final report of a leaf's agent: its last act, and what the orchestrator and the
// developer read instead of the agent's conversation. A model writes it, so the step it
// proves is attested; every field a script can compute itself is cross-checked here.
// TODO: two cross-checks are missing. `lockfileChanges` is not compared with the
// lockfile's diff, which needs the lockfile's format; `regression` is the agent's word:
// no script compares the captures.
import path from "node:path"
import { keepProblems } from "./commandFailure.mjs"
import { countFindingsByDecision, FINDINGS_STEPS } from "./findings.mjs"
import { keepExistingFilesChanged } from "./gitFacts.mjs"
import { keepAcceptedFile, readAcceptedFile } from "./jsonFiles.mjs"
import { EVIDENCE_FIELDS, listEvidenceProblems } from "./questionEvidence.mjs"
import {
  checkJsonText,
  filledText,
  listOf,
  listRepeatedValues,
  objectOf,
  oneOf,
  optional,
  wholeNumber,
} from "./shape.mjs"

/**
 * @typedef {AskedQuestion & import("./questionEvidence.mjs").QuestionEvidence} ReportQuestion
 * A question of a report, with what its agent shows for the developer to decide.
 */
/**
 * @typedef {object} AskedQuestion a doubt the agent could not settle: it goes to the developer
 * @property {string} id "q1"
 * @property {string} text one question, readable alone
 * @property {string} [title] a few words that name what is to decide: what the question
 *   is listed under where several are shown together
 * @property {string[]} options 2 to 4
 * @property {number} [recommended] the index of the option the agent recommends
 * @property {string} [context] why the agent could not decide
 * @property {string} [thread] the URL of the PR thread left open for it
 * @property {string} [designerDraft] for a case the drawing does not show: a draft
 *   comment for the designer
 */
/**
 * @typedef {object} Report
 * @property {string} [prUrl] the leaf's pull request; absent only with `stoppedBeforePr`
 * @property {string} [stoppedBeforePr] why the agent stopped before opening the pull
 *   request (a gate it cannot pass, a check that cannot run): the report then holds a
 *   question for the developer, and no `prUrl`
 * @property {number} diffLines the leaf's weighted size as `pr-tree lines` counts it
 * @property {{ name: string, signature: string, file: string }[]} exports what the leaf
 *   exports, for the briefs of the leaves that build on it
 * @property {string[]} tests the names of the tests it wrote
 * @property {{ command: string, result: "passed" | "failed" | "skipped" }[]} checks
 * @property {Record<import("./findings.mjs").FindingsStep, { kept: number, skipped: number }>} findings
 * @property {ReportQuestion[]} questions
 * @property {{ package: string, dependency: string, from: string, to: string }[]} lockfileChanges
 *   version changes in the lockfile for a package other than the leaf's
 * @property {{ path: string, why: string }[]} sharedFilesTouched the existing files it
 *   changed outside what the plan gives it
 * @property {{ pairs: number, differingPixels: number }} [regression] the before / after
 *   captures compared, when the plan asks for a regression proof
 * @property {{ what: string, command: string }[]} [heldBack] what a skill refused without
 *   the developer's OK, with the exact command for the orchestrator to run
 * @property {string[]} filesTouched every file of its diff
 * @property {string} [overTarget] why no cut was evident, when the size is between the
 *   target and the limit
 * @property {number} [movedLines] the lines only moved, as the agent declared them
 *   before the gate: Git shows them as added
 * @property {string} [overLimitAcceptance] the developer's words accepting the size over
 *   the limit, as recorded before the gate with `pr-tree lines --accepted`
 * @property {{ choice: string, taken: string, why: string }[]} unsettledChoices what the
 *   brief did not settle and the agent decided
 * @property {string[]} briefProblems what the brief got wrong or what slowed the agent down
 * @property {string} [note]
 */

const TEXTS = listOf(filledText)
const FINDINGS_COUNTS = objectOf({ kept: wholeNumber, skipped: wholeNumber })

/** What an agent says of a question it asks, beside the id it gives it in its report. */
export const ASKED_QUESTION_FIELDS = {
  text: filledText,
  title: optional(filledText),
  options: listOf(filledText, { atLeast: 2, atMost: 4 }),
  recommended: optional(wholeNumber),
  context: optional(filledText),
  thread: optional(filledText),
  designerDraft: optional(filledText),
  ...EVIDENCE_FIELDS,
}

const REPORT_SHAPE = objectOf({
  prUrl: optional(filledText),
  stoppedBeforePr: optional(filledText),
  diffLines: wholeNumber,
  exports: listOf(
    objectOf({ name: filledText, signature: filledText, file: filledText }),
  ),
  tests: TEXTS,
  checks: listOf(
    objectOf({
      command: filledText,
      result: oneOf(["passed", "failed", "skipped"]),
    }),
  ),
  findings: objectOf({ simplify: FINDINGS_COUNTS, review: FINDINGS_COUNTS }),
  questions: listOf(objectOf({ id: filledText, ...ASKED_QUESTION_FIELDS })),
  lockfileChanges: listOf(
    objectOf({
      package: filledText,
      dependency: filledText,
      from: filledText,
      to: filledText,
    }),
  ),
  sharedFilesTouched: listOf(objectOf({ path: filledText, why: filledText })),
  regression: optional(
    objectOf({ pairs: wholeNumber, differingPixels: wholeNumber }),
  ),
  heldBack: optional(
    listOf(objectOf({ what: filledText, command: filledText })),
  ),
  filesTouched: TEXTS,
  overTarget: optional(filledText),
  movedLines: optional(wholeNumber),
  overLimitAcceptance: optional(filledText),
  unsettledChoices: listOf(
    objectOf({ choice: filledText, taken: filledText, why: filledText }),
  ),
  briefProblems: TEXTS,
  note: optional(filledText),
})

/**
 * @typedef {object} FactsToCheckReportAgainst what the scripts know by themselves
 * @property {import("./plan.mjs").Leaf} leaf
 * @property {import("./gitFacts.mjs").ChangedFile[]} changedFiles the leaf's diff
 * @property {number} lineCount the leaf's weighted size (countLeafLines)
 * @property {number} declaredMovedLines the lines the agent declared as only moved
 *   before the gate; 0 when it declared none
 * @property {string | null} sizeAcceptanceWords the developer's words accepting the size
 *   over the limit, recorded before the gate; null when they gave none
 * @property {string | null} pullRequestUrl the pull request of the leaf's branch, as
 *   GitHub gives it; null when the branch has none
 * @property {Partial<Record<import("./findings.mjs").FindingsStep, import("./findings.mjs").FindingsFile | null>>} acceptedFindings
 *   per findings step of the leaf, the accepted file or null; a step the repo turned
 *   off is absent
 * @property {string[]} registeredQuestionImages the names of the images registered for
 *   the leaf's questions (pr-tree capture question)
 */

/**
 * @param {Report} report
 * @param {FactsToCheckReportAgainst} facts
 * @returns {string[]}
 */
function listProblemsAgainstFacts(
  report,
  {
    leaf,
    changedFiles,
    lineCount,
    declaredMovedLines,
    sizeAcceptanceWords,
    pullRequestUrl,
    acceptedFindings,
    registeredQuestionImages,
  },
) {
  const changedPaths = changedFiles.map((changedFile) => changedFile.path)
  // Git shows a moved file under its new path only: a report may name the old one too.
  const pathsBeforeMove = changedFiles.flatMap(
    (changedFile) => changedFile.previousPath ?? [],
  )
  const ownedPaths = leaf.owns.map((owned) => owned.path)
  const sharedPathsReported = report.sharedFilesTouched.map(
    (shared) => shared.path,
  )
  const questionIds = report.questions.map((question) => question.id)
  return [
    ...keepProblems([
      ...(report.stoppedBeforePr === undefined
        ? [
            pullRequestUrl === null &&
              `the leaf's branch has no pull request on GitHub: open the draft PR before the report, or, when you cannot open it, say why in "stoppedBeforePr" and ask the developer what to do in "questions"`,
            pullRequestUrl !== null &&
              report.prUrl !== pullRequestUrl &&
              `"prUrl" is ${report.prUrl ?? "absent"}, and the pull request of the leaf's branch is ${pullRequestUrl}`,
          ]
        : [
            report.prUrl !== undefined &&
              `"prUrl" and "stoppedBeforePr" are both given: a report names its pull request, or says why it has none`,
            pullRequestUrl !== null &&
              `"stoppedBeforePr" is given, and the leaf's branch has a pull request: ${pullRequestUrl}`,
            report.questions.length === 0 &&
              `"stoppedBeforePr" is given without a question: ask the developer what to do in "questions"`,
          ]),
      (report.movedLines ?? 0) !== declaredMovedLines &&
        `"movedLines" is ${report.movedLines ?? "absent"}, and ${declaredMovedLines} line(s) were declared as only moved before the gate (pr-tree lines --moved <n>)`,
      (report.overLimitAcceptance ?? null) !== sizeAcceptanceWords &&
        (sizeAcceptanceWords === null
          ? `"overLimitAcceptance" is given, and no acceptance of the size over the limit was recorded before the gate (pr-tree lines --accepted "<the developer's words>")`
          : `"overLimitAcceptance" must repeat the developer's words recorded before the gate (pr-tree lines --accepted), as they are: "${sizeAcceptanceWords}"`),
      report.diffLines !== lineCount &&
        `"diffLines" is ${report.diffLines}, and the leaf's diff counts ${lineCount} weighted added or modified lines (pr-tree lines)`,
    ]),
    ...FINDINGS_STEPS.flatMap((step) => {
      const findingsFile = acceptedFindings[step]
      if (findingsFile === undefined) return []
      if (findingsFile === null)
        // An agent stopped before its pull request may have stopped before this step.
        return report.stoppedBeforePr !== undefined
          ? []
          : [
              `no findings file was accepted for ${step}: register it first (pr-tree findings ${step} <file>)`,
            ]
      const { kept, skipped } = countFindingsByDecision(findingsFile)
      const reported = report.findings[step]
      return [
        ...keepProblems([
          (reported.kept !== kept || reported.skipped !== skipped) &&
            `"findings.${step}" says ${reported.kept} kept and ${reported.skipped} skipped, and the accepted findings file holds ${kept} kept and ${skipped} skipped`,
        ]),
        ...findingsFile.findings
          .filter(
            (finding) =>
              finding.questionId !== undefined &&
              !questionIds.includes(finding.questionId),
          )
          .map(
            (finding) =>
              `the ${step} finding "${finding.title}" is left to the question "${finding.questionId}", which "questions" does not hold`,
          ),
      ]
    }),
    ...listRepeatedValues(questionIds).map(
      (questionId) => `two questions share the id "${questionId}"`,
    ),
    ...report.questions
      .filter(
        (question) =>
          question.recommended !== undefined &&
          question.recommended >= question.options.length,
      )
      .map(
        (question) =>
          `the question "${question.id}" recommends the option ${question.recommended}, and its options are numbered from 0 to ${question.options.length - 1}`,
      ),
    ...report.questions.flatMap((question) =>
      listEvidenceProblems(question, {
        leafKind: leaf.kind,
        registeredImages: registeredQuestionImages,
      }),
    ),
    ...changedPaths
      .filter((changedPath) => !report.filesTouched.includes(changedPath))
      .map(
        (changedPath) =>
          `"filesTouched" lacks a file of the diff: ${changedPath}`,
      ),
    ...report.filesTouched
      .filter(
        (touchedPath) =>
          !changedPaths.includes(touchedPath) &&
          !pathsBeforeMove.includes(touchedPath),
      )
      .map(
        (touchedPath) =>
          `"filesTouched" names a file the diff does not change: ${touchedPath}`,
      ),
    ...keepExistingFilesChanged(changedFiles)
      .filter(
        (changedFile) =>
          !ownedPaths.includes(changedFile.path) &&
          !sharedPathsReported.includes(changedFile.path),
      )
      .map(
        (changedFile) =>
          `"sharedFilesTouched" lacks an existing file the plan does not give to the leaf: ${changedFile.path}`,
      ),
  ]
}

/**
 * @param {string} fileText what the agent wrote
 * @param {FactsToCheckReportAgainst} facts
 * @returns {{ problems: string[], report: Report | null }} `report` is null when the
 *   shape is wrong
 */
export function checkReportText(fileText, facts) {
  const { problems, content } = checkJsonText(fileText, REPORT_SHAPE)
  if (problems.length) return { problems, report: null }
  const report = /** @type {Report} */ (content)
  return { problems: listProblemsAgainstFacts(report, facts), report }
}

const REPORT_FILE = "report.json"

/**
 * Keeps a report that passed the checks as the proof of the step "report".
 * @param {string} leafFolder
 * @param {string} fileText
 */
export const acceptReport = (leafFolder, fileText) =>
  keepAcceptedFile(path.join(leafFolder, REPORT_FILE), fileText)

/**
 * @param {string} leafFolder
 * @returns {{ report: Report, acceptedAt: string } | null} null when no report was
 *   accepted for the leaf; `acceptedAt` is ISO 8601 in UTC
 */
export function readAcceptedReport(leafFolder) {
  const accepted = readAcceptedFile(path.join(leafFolder, REPORT_FILE))
  return (
    accepted && { report: accepted.content, acceptedAt: accepted.acceptedAt }
  )
}
