// @ts-check
// The questions of a plan's leaves: what an agent could not decide and reported. A
// question is open until the developer answers it, then answered until the
// orchestrator applied the answer. They are kept in questions.json of the plan folder.
// TODO: answering a question and applying its answer are missing.
import path from "node:path"
import { readCheckedJsonFile, writeJsonFile } from "./jsonFiles.mjs"
import { LEAF_ID } from "./plan.mjs"
import {
  filledText,
  listOf,
  objectOf,
  oneOf,
  optional,
  wholeNumber,
} from "./shape.mjs"

/**
 * @typedef {object} Question
 * @property {string} id the leaf's id, then the question's rank among the leaf's own:
 *   "4.2/1"
 * @property {string} leaf
 * @property {string} launchAt the `at` of the launch whose report asked it
 * @property {string} askedAt when the report was accepted, ISO 8601 in UTC
 * @property {string} text one question, readable alone
 * @property {string[]} options 2 to 4
 * @property {number} [recommended] the position, from 0, of the option the agent
 *   recommends
 * @property {string} [context] why the agent could not decide
 * @property {string} [thread] the URL of the PR thread left open for it
 * @property {string} [designerDraft] for a case the drawing does not show: a draft
 *   comment for the designer
 * @property {"open" | "answered" | "applied"} status `open`: it waits for the
 *   developer. `answered`: it waits for the orchestrator to act on the answer.
 *   `applied`: nothing waits
 */

const QUESTIONS_FILE = "questions.json"
const QUESTIONS_SHAPE = listOf(
  objectOf({
    id: filledText,
    leaf: LEAF_ID,
    launchAt: filledText,
    askedAt: filledText,
    text: filledText,
    options: listOf(filledText, { atLeast: 2, atMost: 4 }),
    recommended: optional(wholeNumber),
    context: optional(filledText),
    thread: optional(filledText),
    designerDraft: optional(filledText),
    status: oneOf(["open", "answered", "applied"]),
  }),
)

/**
 * @param {string} planFolder
 * @returns {Question[]} every question of the plan's leaves, oldest first; [] when no
 *   report asked one
 */
export const readQuestions = (planFolder) =>
  /** @type {Question[] | null} */ (
    readCheckedJsonFile(path.join(planFolder, QUESTIONS_FILE), QUESTIONS_SHAPE)
  ) ?? []

/**
 * @param {Question} question
 * @returns {boolean} whether something still waits about it: the developer's answer, or
 *   the orchestrator's act on it
 */
export const isQuestionWaiting = (question) => question.status !== "applied"

/**
 * Keeps the questions of a report that was just accepted. A report registered again for
 * the same launch replaces the questions of that launch nobody answered yet.
 * @param {string} planFolder
 * @param {object} asked
 * @param {string} asked.leafId
 * @param {string} asked.launchAt the `at` of the launch the report is of
 * @param {import("./report.mjs").ReportQuestion[]} asked.reportQuestions
 * @param {string} asked.now ISO 8601 in UTC
 * @returns {Question[]} the questions the report opened
 */
export function openQuestionsOfReport(
  planFolder,
  { leafId, launchAt, reportQuestions, now },
) {
  const kept = readQuestions(planFolder).filter(
    (question) =>
      !(
        question.leaf === leafId &&
        question.launchAt === launchAt &&
        question.status === "open"
      ),
  )
  const lastRank = Math.max(
    0,
    ...kept
      .filter((question) => question.leaf === leafId)
      .map((question) => Number(question.id.split("/")[1])),
  )
  /** @type {Question[]} */
  const opened = reportQuestions.map(
    ({ id: _idInReport, ...asked }, position) => ({
      id: `${leafId}/${lastRank + position + 1}`,
      leaf: leafId,
      launchAt,
      askedAt: now,
      ...asked,
      status: "open",
    }),
  )
  if (opened.length || kept.length)
    writeJsonFile(path.join(planFolder, QUESTIONS_FILE), [...kept, ...opened])
  return opened
}
