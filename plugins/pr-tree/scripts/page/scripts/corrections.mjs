// @ts-check
// What the developer asks to change on the page: free words about a leaf or about the
// plan, the answer to a question, a setting of the plan. A page given by a server sends
// them to the inbox of the plan; a page written as a file builds the text the developer
// pastes in the conversation. Pure: no document here.

/**
 * @typedef {{ type: "plan-correction", leaf: string | null, words: string }
 *   | { type: "plan-answer", question: string, option: number }
 *   | { type: "plan-setting", setting: PlanSettingName, value: string | number }} Correction
 * `plan-correction`: the developer's own words, about one leaf, or about the whole plan
 * when `leaf` is null. `plan-answer`: the option they pick for a question of the plan,
 * from 0. `plan-setting`: the value they want for a setting of the plan.
 */
/** @typedef {"tool" | "lineTarget" | "lineLimit"} PlanSettingName */

/**
 * @param {string | null} leafId null for the whole plan
 * @returns {string} what the developer's own words are about: "leaf:4.2", "plan"
 */
export const nameSubjectOfWords = (leafId) =>
  leafId === null ? "plan" : `leaf:${leafId}`

/**
 * @param {string} questionId
 * @returns {string} what the answer to a question is about: "answer:p1"
 */
export const nameSubjectOfAnswer = (questionId) => `answer:${questionId}`

/**
 * @param {PlanSettingName} setting
 * @returns {string} what a change of a setting is about: "setting:lineTarget"
 */
export const nameSubjectOfSetting = (setting) => `setting:${setting}`

/**
 * What a correction is about. Two corrections about the same thing do not add up: the
 * later one replaces the earlier.
 * @param {Correction} correction
 * @returns {string} "leaf:4.2", "plan", "answer:p1", "setting:lineTarget"
 */
export function findCorrectionSubject(correction) {
  if (correction.type === "plan-answer")
    return nameSubjectOfAnswer(correction.question)
  if (correction.type === "plan-setting")
    return nameSubjectOfSetting(correction.setting)
  return nameSubjectOfWords(correction.leaf)
}

/**
 * @param {Correction[]} corrections
 * @param {string} subject as findCorrectionSubject gives it
 * @returns {Correction | undefined} the correction about that subject
 */
export const findCorrectionAbout = (corrections, subject) =>
  corrections.find(
    (correction) => findCorrectionSubject(correction) === subject,
  )

/**
 * @param {{ id: string, options: string[] }[]} questions the questions of the plan
 * @param {Extract<Correction, { type: "plan-answer" }>} answer
 * @returns {string} the option the developer picked, in the plan's words
 */
export const findPickedOptionText = (questions, answer) =>
  // The corrections are kept for one version of the plan: its questions are all there.
  /** @type {{ options: string[] }} */ (
    questions.find((question) => question.id === answer.question)
  ).options[answer.option]

/**
 * @param {Correction[]} corrections
 * @param {string} subject as findCorrectionSubject gives it
 * @returns {Correction[]} the corrections without the one about that subject
 */
export const removeCorrection = (corrections, subject) =>
  corrections.filter(
    (correction) => findCorrectionSubject(correction) !== subject,
  )

/**
 * @param {Correction[]} corrections
 * @param {Correction} correction
 * @returns {Correction[]} the corrections with this one, in place of an earlier one
 *   about the same subject
 */
export const setCorrection = (corrections, correction) => [
  ...removeCorrection(corrections, findCorrectionSubject(correction)),
  correction,
]

/**
 * @param {Correction[]} corrections
 * @param {string} leafId
 * @param {{ id: string, about: string[] }[]} questions the questions of the plan
 * @returns {boolean} whether a correction waits on the leaf: its own words, or the
 *   answer to a question about it
 */
export const isLeafCorrected = (corrections, leafId, questions) =>
  corrections.some(
    (correction) =>
      (correction.type === "plan-correction" && correction.leaf === leafId) ||
      (correction.type === "plan-answer" &&
        questions.some(
          (question) =>
            question.id === correction.question &&
            question.about.includes(leafId),
        )),
  )

/**
 * @param {Correction} correction
 * @returns {import("../../lib/inbox.mjs").GivenItem} the correction as the inbox takes it
 */
export function buildInboxItemOfCorrection(correction) {
  if (correction.type !== "plan-correction") return correction
  const { leaf, ...correctionOfPlan } = correction
  // The inbox takes words about the whole plan as an item that names no leaf.
  return leaf === null ? correctionOfPlan : { ...correctionOfPlan, leaf }
}

// How much of the plan's hash names a version of the plan in a text a person reads.
const SHORT_HASH_LENGTH = 8

/**
 * The text the developer pastes in the conversation for the orchestrator, in English
 * whatever the page's language: the orchestrator reads it. The developer's own words
 * are carried unchanged.
 * @param {{ story: { key: string }, planHash: string, questions: { id: string, options: string[] }[] }} pageData
 * @param {Correction[]} corrections
 * @returns {string}
 */
export function buildCorrectionsText(pageData, corrections) {
  const lines = corrections.map((correction) => {
    if (correction.type === "plan-correction")
      return correction.leaf === null
        ? `- the plan: ${correction.words}`
        : `- leaf ${correction.leaf}: ${correction.words}`
    if (correction.type === "plan-setting")
      return `- setting ${correction.setting}: ${correction.value}`
    return `- question ${correction.question}: option ${correction.option}, "${findPickedOptionText(pageData.questions, correction)}"`
  })
  return [
    `Corrections to the plan of ${pageData.story.key} (plan ${pageData.planHash.slice(0, SHORT_HASH_LENGTH)}):`,
    ...lines,
    'Apply them to plan.json. My words go to developerDecisions unchanged; a leaf I corrected gets decidedBy "developer", and is named with --corrected when you render the plan again.',
  ].join("\n")
}

/**
 * The message by which the developer approves the plan, to paste in the conversation,
 * from a page that no server takes the approval of.
 * @param {{ story: { key: string }, planHash: string }} pageData
 * @param {string} authorization the sentence the developer agreed to, in the page's language
 * @returns {string}
 */
export const buildApprovalText = (pageData, authorization) =>
  [
    `I approve the plan of ${pageData.story.key} (plan ${pageData.planHash.slice(0, SHORT_HASH_LENGTH)}).`,
    `My authorization, in my own words: « ${authorization} »`,
  ].join("\n")

/**
 * The text of the approval of a change, for a page that has no server to send it to.
 * @param {{ story: { key: string }, planHash: string }} pageData
 * @param {string} sentence what the developer agreed to, in the page's language
 * @returns {string}
 */
export const buildChangeApprovalText = (pageData, sentence) =>
  [
    `I approve the change of the plan of ${pageData.story.key} (plan ${pageData.planHash.slice(0, SHORT_HASH_LENGTH)}).`,
    `In my own words: « ${sentence} »`,
  ].join("\n")
