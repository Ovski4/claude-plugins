// @ts-check
// The orchestrator's check of a leaf whose agent reported: what no script can judge is
// read by the orchestrator, which then says so in check.json. A model writes it, so the
// step it proves is attested; what a script can cross-check is checked here: the check
// is of the pull request as it is, and names every diff it had to read.
import fs from "node:fs"
import path from "node:path"
import { keepProblems } from "./commandFailure.mjs"
import { quoteForShell } from "./commandPlaceholders.mjs"
import { keepExistingFilesChanged } from "./gitFacts.mjs"
import { keepAcceptedFile } from "./jsonFiles.mjs"
import {
  checkJsonText,
  filledText,
  listOf,
  objectOf,
  optional,
} from "./shape.mjs"

/**
 * @typedef {object} Check what the orchestrator says it checked of a leaf
 * @property {string} head the last commit of the pull request it checked
 * @property {string[]} riskyDiffsRead the existing files the leaf changed, each read:
 *   a change to a file that was there may break what used it
 * @property {"none" | { what: string, questionId: string }[]} drawingDepartures where
 *   the leaf departs from the design it implements: each is tied to a question for
 *   the developer; "none" when it departs nowhere, and for a leaf without a design
 * @property {string} [note]
 */

const CHECK_FILE = "check.json"
const CHECK_SHAPE = objectOf({
  head: filledText,
  riskyDiffsRead: listOf(filledText),
  /** @type {import("./shape.mjs").ShapeCheck} */
  drawingDepartures: (value, where) =>
    value === "none"
      ? []
      : Array.isArray(value)
        ? listOf(objectOf({ what: filledText, questionId: filledText }), {
            atLeast: 1,
          })(value, where)
        : [`"${where}" must be "none" or a list of departures`],
  note: optional(filledText),
})

/**
 * @param {Check} check
 * @returns {{ what: string, questionId: string }[]} its departures from the design,
 *   none included
 */
export const listDepartures = (check) =>
  check.drawingDepartures === "none" ? [] : check.drawingDepartures

/**
 * @typedef {object} LeafToCheck what a check is of
 * @property {import("./gitFacts.mjs").LeafGitFacts} git the leaf's branch
 * @property {import("./githubFacts.mjs").PrFacts} pr the leaf's pull request
 * @property {import("./report.mjs").Report} report the accepted report
 * @property {import("./questions.mjs").Question[]} questions the leaf's own
 */

/**
 * @param {LeafToCheck} leafToCheck
 * @param {string} repoFolder where the commands it prints are run from
 * @returns {string[]} what the orchestrator has to look at before it writes check.json,
 *   one line each
 */
export function describeWhatToCheck(
  { git, pr, report, questions },
  repoFolder,
) {
  const threadsOfQuestions = questions.map((question) => question.thread)
  const unexplainedThreads = pr.openThreads.filter(
    (thread) => !threadsOfQuestions.includes(thread.url),
  )
  /**
   * @param {string} heading
   * @param {string[]} lines
   */
  const list = (heading, lines) =>
    lines.length ? [heading, ...lines.map((line) => `  - ${line}`)] : []
  return [
    `Pull request #${pr.number}, at ${pr.headCommit}: ${pr.url}`,
    ...list(
      "Existing files the leaf changed, each to read:",
      // A renamed file is read with its earlier path, for Git to show what changed in
      // it and not a whole new file.
      keepExistingFilesChanged(git.changedFiles).map(
        ({ path: changedPath, previousPath }) =>
          `${changedPath}: git -C ${quoteForShell([repoFolder])} diff -M ${git.mergeBase}..${git.head} -- ${quoteForShell([...(previousPath === undefined ? [] : [previousPath]), changedPath])}`,
      ),
    ),
    ...list(
      "Existing files it changed outside what the plan gives it, as its agent says:",
      report.sharedFilesTouched.map(({ path: file, why }) => `${file}: ${why}`),
    ),
    ...list(
      "Choices the brief did not settle, as its agent took them:",
      report.unsettledChoices.map(
        ({ choice, taken, why }) => `${choice}: ${taken} (${why})`,
      ),
    ),
    ...list(
      "Versions it changed in the lockfile for other packages:",
      report.lockfileChanges.map(
        (change) =>
          `${change.dependency} of ${change.package}: ${change.from} → ${change.to}`,
      ),
    ),
    ...list(
      "Commands a skill held back, for you to run:",
      (report.heldBack ?? []).map(({ what, command }) => `${what}: ${command}`),
    ),
    ...list(
      "Its questions for the developer:",
      questions.map(
        (question) => `${question.id} (${question.status}): ${question.text}`,
      ),
    ),
    ...list(
      "Threads left open that no question explains:",
      unexplainedThreads.map((thread) => thread.url),
    ),
  ]
}

/**
 * @param {string} fileText what the orchestrator wrote
 * @param {LeafToCheck & { hasDesign: boolean }} leafToCheck `hasDesign`: the leaf
 *   implements a design, so it may depart from it
 * @returns {string[]} every problem of the file
 */
export function checkCheckText(fileText, { git, pr, questions, hasDesign }) {
  const { problems: shapeProblems, content } = checkJsonText(
    fileText,
    CHECK_SHAPE,
  )
  if (shapeProblems.length) return shapeProblems
  const check = /** @type {Check} */ (content)
  const riskyDiffs = keepExistingFilesChanged(git.changedFiles).map(
    (changedFile) => changedFile.path,
  )
  const departures = listDepartures(check)
  const questionIds = questions.map((question) => question.id)
  return keepProblems([
    check.head !== pr.headCommit &&
      `"head" is ${check.head}, and the pull request is at ${pr.headCommit}: check it as it is`,
    ...riskyDiffs
      .filter((changedPath) => !check.riskyDiffsRead.includes(changedPath))
      .map(
        (changedPath) =>
          `"riskyDiffsRead" lacks ${changedPath}, an existing file the leaf changed`,
      ),
    ...check.riskyDiffsRead
      .filter((readPath) => !riskyDiffs.includes(readPath))
      .map(
        (readPath) =>
          `"riskyDiffsRead" names ${readPath}, which is not an existing file the leaf changed`,
      ),
    departures.length > 0 &&
      !hasDesign &&
      '"drawingDepartures" must be "none": the leaf implements no design',
    ...departures
      .filter(({ questionId }) => !questionIds.includes(questionId))
      .map(
        ({ what, questionId }) =>
          `the departure "${what}" names the question ${questionId}, which the leaf did not ask: a choice the design does not draw is the developer's`,
      ),
  ])
}

/**
 * Keeps a check that passed its rules as the proof of the step "orchestrator-check".
 * @param {string} leafFolder
 * @param {string} fileText
 */
export const acceptCheck = (leafFolder, fileText) =>
  keepAcceptedFile(path.join(leafFolder, CHECK_FILE), fileText)

/**
 * @param {string} leafFolder
 * @returns {{ check: Check, acceptedAt: string } | null} null when no check was
 *   accepted for the leaf, and when the file kept is damaged: the leaf is then to check
 *   again, and the state of the plan's other leaves stays readable. `acceptedAt` is ISO
 *   8601 in UTC
 */
export function readAcceptedCheck(leafFolder) {
  const checkFile = path.join(leafFolder, CHECK_FILE)
  if (!fs.existsSync(checkFile)) return null
  const { problems, content } = checkJsonText(
    fs.readFileSync(checkFile, "utf8"),
    CHECK_SHAPE,
  )
  if (problems.length) return null
  return {
    check: /** @type {Check} */ (content),
    acceptedAt: fs.statSync(checkFile).mtime.toISOString(),
  }
}
