// @ts-check
// The questions of a plan's leaves: what an agent could not decide and reported. A
// question is open until the developer answers it, then answered until the
// orchestrator says how it applied the answer. They are kept in questions.json of the
// plan folder, and none is ever removed from it: an id names one question for good.
import path from "node:path"
import { keepProblems } from "./commandFailure.mjs"
import { readCheckedJsonFile, writeJsonFile } from "./jsonFiles.mjs"
import { LEAF_ID } from "./plan.mjs"
import { ASKED_QUESTION_FIELDS } from "./report.mjs"
import {
  filledText,
  listOf,
  objectOf,
  oneOf,
  optional,
  wholeNumber,
} from "./shape.mjs"

/**
 * @typedef {"commit" | "no-change" | "new-leaf" | "designer-asked" | "brief-note" | "asked-back"} HowApplied
 * `commit`: a change on the leaf's branch. `no-change`: the answer asks for nothing.
 * `new-leaf`: the work goes to a leaf added to the plan. `designer-asked`: the
 * developer asks the designer, and will answer again. `brief-note`: the answer concerns
 * a leaf not launched yet, whose brief will carry it. `asked-back`: the developer's
 * answer picks nothing and asks something back; the orchestrator replied to it, and the
 * developer will answer again.
 */
export const HOWS_APPLIED = /** @type {HowApplied[]} */ ([
  "commit",
  "no-change",
  "new-leaf",
  "designer-asked",
  "brief-note",
  "asked-back",
])

/** The ways of applying an answer that open the question again for another answer. */
const HOWS_THAT_OPEN_AGAIN = ["designer-asked", "asked-back"]

/**
 * @typedef {object} QuestionLife what happens to a question once it is asked
 * @property {string} id the leaf's id, then the question's rank among the leaf's own:
 *   "4.2/1"
 * @property {string} leaf
 * @property {string} launchAt the `at` of the launch whose report asked it
 * @property {string} askedAt when the report was accepted, ISO 8601 in UTC
 * @property {"open" | "answered" | "applied" | "withdrawn"} status `open`: it waits for
 *   the developer. `answered`: it waits for the orchestrator to act on the answer.
 *   `applied`: nothing waits. `withdrawn`: its report was registered again without it,
 *   before anybody answered
 * @property {{ option?: number, words?: string, at: string, via: "page" | "chat", inboxItem: string }} [answer]
 *   the developer's answer, kept as given: an option by its position from 0, their own
 *   words, or both; `via`, where they gave it; `inboxItem`, the id of the inbox item
 *   that carries it to the orchestrator
 * @property {{ at: string, how: HowApplied, ref?: string, leaf?: string }} [applied]
 *   how the orchestrator acted on the answer; `ref`: the commit that applied it;
 *   `leaf`: the later leaf whose brief carries the answer, or the leaf that was added
 *   to the plan
 * @property {string} [designerAskedAt] when the developer's answer was to ask the
 *   designer: the question is open since, for the answer that will come back
 * @property {string} [askedBackAt] when the developer's answer asked something back
 *   and was replied to: the question is open since, for the option they will pick
 */
/**
 * @typedef {Omit<import("./report.mjs").ReportQuestion, "id"> & QuestionLife} Question
 * A question as its agent asked it, and what happened to it since.
 */

const QUESTIONS_FILE = "questions.json"
const QUESTIONS_SHAPE = listOf(
  objectOf({
    id: filledText,
    leaf: LEAF_ID,
    launchAt: filledText,
    askedAt: filledText,
    ...ASKED_QUESTION_FIELDS,
    status: oneOf(["open", "answered", "applied", "withdrawn"]),
    answer: optional(
      objectOf({
        option: optional(wholeNumber),
        words: optional(filledText),
        at: filledText,
        via: oneOf(["page", "chat"]),
        inboxItem: filledText,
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
    askedBackAt: optional(filledText),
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
 * @param {string} planFolder
 * @param {(questions: Question[]) => Question[]} change
 * @returns {Question[]} the questions as kept from then on
 */
function changeQuestions(planFolder, change) {
  const questions = change(readQuestions(planFolder))
  writeJsonFile(path.join(planFolder, QUESTIONS_FILE), questions)
  return questions
}

/**
 * @param {Question[]} questionsOfLeaf
 * @returns {"developer" | "orchestrator" | null} whose move the leaf's questions wait
 *   for: the developer's while one is open; else the orchestrator's while one is
 *   answered and not applied; null when nothing waits
 */
export function findWhoQuestionsWaitFor(questionsOfLeaf) {
  if (questionsOfLeaf.some((question) => question.status === "open"))
    return "developer"
  return questionsOfLeaf.some((question) => question.status === "answered")
    ? "orchestrator"
    : null
}

/**
 * Keeps the questions of a report that was just accepted. A report asks a question again
 * when its text is one a report of the leaf asked, in this launch or an earlier one (a
 * follow-up often registers the first report again, completed): that question stays as
 * it is, answered or not. A question of this launch the report no longer asks, and that
 * nobody answered, is withdrawn.
 * @param {string} planFolder
 * @param {object} asked
 * @param {string} asked.leafId
 * @param {string} asked.launchAt the `at` of the launch the report is of
 * @param {import("./report.mjs").ReportQuestion[]} asked.reportQuestions
 * @param {string} asked.now ISO 8601 in UTC
 */
export function openQuestionsOfReport(
  planFolder,
  { leafId, launchAt, reportQuestions, now },
) {
  const known = readQuestions(planFolder)
  if (!known.length && !reportQuestions.length) return
  changeQuestions(planFolder, () => {
    const textsOfReport = reportQuestions.map((question) => question.text)
    /** @param {Question} question */
    const isOfThisLaunch = (question) =>
      question.leaf === leafId && question.launchAt === launchAt
    const kept = known.map((question) =>
      isOfThisLaunch(question) &&
      question.status === "open" &&
      question.designerAskedAt === undefined &&
      question.askedBackAt === undefined &&
      !textsOfReport.includes(question.text)
        ? { ...question, status: /** @type {const} */ ("withdrawn") }
        : question,
    )
    const textsAskedBefore = kept
      .filter(
        (question) =>
          question.leaf === leafId && question.status !== "withdrawn",
      )
      .map((question) => question.text)
    const rankCount = kept.filter((question) => question.leaf === leafId).length
    return [
      ...kept,
      ...reportQuestions
        .filter((question) => !textsAskedBefore.includes(question.text))
        .map(({ id: _idInReport, ...question }, position) => ({
          id: `${leafId}/${rankCount + position + 1}`,
          leaf: leafId,
          launchAt,
          askedAt: now,
          ...question,
          status: /** @type {const} */ ("open"),
        })),
    ]
  })
}

/**
 * Keeps the developer's answer to a question that is open: from then on the question
 * waits for the orchestrator.
 * @param {string} planFolder
 * @param {string} questionId
 * @param {NonNullable<Question["answer"]>} answer
 */
export const answerQuestion = (planFolder, questionId, answer) =>
  changeQuestions(planFolder, (questions) =>
    questions.map((question) =>
      question.id === questionId && question.status === "open"
        ? { ...question, status: "answered", answer }
        : question,
    ),
  )

/**
 * @param {object} facts
 * @param {Question | undefined} facts.question the question to apply the answer of
 * @param {{ how?: string, ref?: string, leaf?: string }} facts.asked what the
 *   orchestrator says it did, as the command line gives it
 * @param {string[]} facts.leafIdsOfPlan
 * @param {string[]} facts.launchedLeafIds
 * @returns {string[]} why it cannot be recorded; none when it can
 */
export function listApplyProblems({
  question,
  asked: { how, ref, leaf },
  leafIdsOfPlan,
  launchedLeafIds,
}) {
  const needsLeaf = how === "new-leaf" || how === "brief-note"
  return keepProblems([
    !question && "no leaf asked it",
    question !== undefined &&
      question.status !== "answered" &&
      `it is ${question.status === "open" ? "not answered yet" : `${question.status} already`}`,
    !HOWS_APPLIED.includes(/** @type {HowApplied} */ (how)) &&
      `--how says how the answer was applied: ${HOWS_APPLIED.join(", ")}`,
    how === "commit" && !ref && "--ref names the commit that applied it",
    needsLeaf &&
      !leafIdsOfPlan.includes(/** @type {string} */ (leaf)) &&
      "--leaf names a leaf of the plan",
    how === "brief-note" &&
      launchedLeafIds.includes(/** @type {string} */ (leaf)) &&
      `the leaf ${leaf} is launched already: its agent has its brief`,
  ])
}

/**
 * Records how the orchestrator acted on an answer. The question is settled from then
 * on, except when the answer was to ask the designer or asked something back: it is
 * open, without its answer, for the one that will come back.
 * @param {string} planFolder
 * @param {string} questionId an answered question
 * @param {NonNullable<Question["applied"]>} applied
 */
export const applyAnswer = (planFolder, questionId, applied) =>
  changeQuestions(planFolder, (questions) =>
    questions.map((question) => {
      if (question.id !== questionId) return question
      if (!HOWS_THAT_OPEN_AGAIN.includes(applied.how))
        return { ...question, status: "applied", applied }
      const { answer: _answerThatSettledNothing, ...asked } = question
      return {
        ...asked,
        status: "open",
        ...(applied.how === "designer-asked"
          ? { designerAskedAt: applied.at }
          : { askedBackAt: applied.at }),
      }
    }),
  )

/**
 * @param {Question[]} questions of a plan
 * @param {string} leafId a leaf about to be launched
 * @returns {Question[]} the questions other leaves asked whose answer the orchestrator
 *   left for this leaf's brief
 */
export const listAnswersForBriefOf = (questions, leafId) =>
  questions.filter(
    (question) =>
      question.applied?.how === "brief-note" &&
      question.applied.leaf === leafId,
  )
