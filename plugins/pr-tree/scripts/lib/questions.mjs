// @ts-check
// The questions of a plan's leaves: what an agent could not decide and reported. A
// question is open until the developer answers it, then answered until the
// orchestrator says how it applied the answer. They are kept in questions.json of the
// plan folder.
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
 * @property {{ option?: number, words?: string, at: string, via: "page" | "chat" }} [answer]
 *   the developer's answer, kept as given: an option by its position from 0, their own
 *   words, or both; `via`, where they gave it
 * @property {{ at: string, how: HowApplied, ref?: string, leaf?: string }} [applied]
 *   how the orchestrator acted on the answer; `ref`: the commit that applied it, or
 *   whatever names what was done; `leaf`: the later leaf whose brief carries the
 *   answer, or the leaf that was added to the plan
 * @property {string} [designerAskedAt] when the developer's answer was to ask the
 *   designer: the question is open again since, for the answer that will come back
 */

/**
 * @typedef {"commit" | "no-change" | "new-leaf" | "designer-asked" | "brief-note"} HowApplied
 * `commit`: a change on the leaf's branch. `no-change`: the answer asks for nothing.
 * `new-leaf`: the work goes to a leaf added to the plan. `designer-asked`: the
 * developer asks the designer, and will answer again. `brief-note`: the answer concerns
 * a leaf not launched yet, whose brief will carry it.
 */
export const HOWS_APPLIED = /** @type {HowApplied[]} */ ([
  "commit",
  "no-change",
  "new-leaf",
  "designer-asked",
  "brief-note",
])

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
    answer: optional(
      objectOf({
        option: optional(wholeNumber),
        words: optional(filledText),
        at: filledText,
        via: oneOf(["page", "chat"]),
      }),
    ),
    applied: optional(
      objectOf({
        at: filledText,
        how: oneOf(HOWS_APPLIED),
        ref: optional(filledText),
        leaf: optional(LEAF_ID),
      }),
    ),
    designerAskedAt: optional(filledText),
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

/**
 * Keeps the developer's answer to a question that is open: from then on the question
 * waits for the orchestrator.
 * @param {string} planFolder
 * @param {string} questionId
 * @param {NonNullable<Question["answer"]>} answer
 */
export const answerQuestion = (planFolder, questionId, answer) =>
  writeJsonFile(
    path.join(planFolder, QUESTIONS_FILE),
    readQuestions(planFolder).map((question) =>
      question.id === questionId && question.status === "open"
        ? { ...question, status: "answered", answer }
        : question,
    ),
  )

/**
 * Records how the orchestrator acted on an answer. The question is settled from then
 * on, except when the answer was to ask the designer: it is open again, for the answer
 * that will come back.
 * @param {string} planFolder
 * @param {string} questionId an answered question
 * @param {NonNullable<Question["applied"]>} applied
 */
export const applyAnswer = (planFolder, questionId, applied) =>
  writeJsonFile(
    path.join(planFolder, QUESTIONS_FILE),
    readQuestions(planFolder).map((question) => {
      if (question.id !== questionId) return question
      if (applied.how !== "designer-asked")
        return { ...question, status: "applied", applied }
      const { answer: _answerToAskTheDesigner, ...asked } = question
      return { ...asked, status: "open", designerAskedAt: applied.at }
    }),
  )

/**
 * @param {Question} question an answered question
 * @returns {string} the developer's answer in words: the option they picked, then
 *   their own words
 */
export function describeAnswer({ options, answer }) {
  const { option, words } = /** @type {NonNullable<Question["answer"]>} */ (
    answer
  )
  return [
    ...(option === undefined ? [] : [options[option]]),
    ...(words === undefined ? [] : [words]),
  ].join(" — ")
}
