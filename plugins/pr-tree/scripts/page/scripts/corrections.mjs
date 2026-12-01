// @ts-check
// What the developer asks to change on the page: free words about a leaf or about the
// plan, the answer to a question, a setting of the plan. The page writes no file: it
// builds the text the developer pastes in the conversation. Pure: no document here.

/**
 * @typedef {{ type: "plan-correction", leaf: string | null, words: string }
 *   | { type: "plan-answer", question: string, option: number }
 *   | { type: "plan-setting", setting: PlanSettingName, value: string | number }} Correction
 * `plan-correction`: the developer's own words, about one leaf, or about the whole plan
 * when `leaf` is null. `plan-answer`: the option they pick for a question of the plan,
 * from 0. `plan-setting`: the value they want for a setting of the plan.
 */
/** @typedef {"tool" | "lineTarget" | "lineLimit" | "agentsPerWave"} PlanSettingName */

/**
 * What a correction is about. Two corrections about the same thing do not add up: the
 * later one replaces the earlier.
 * @param {Correction} correction
 * @returns {string} "leaf:4.2", "plan", "answer:p1", "setting:lineTarget"
 */
export function findCorrectionSubject(correction) {
  if (correction.type === "plan-answer") return `answer:${correction.question}`
  if (correction.type === "plan-setting") return `setting:${correction.setting}`
  return correction.leaf === null ? "plan" : `leaf:${correction.leaf}`
}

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
    const question = pageData.questions.find(
      (each) => each.id === correction.question,
    )
    return `- question ${correction.question}: option ${correction.option}, "${question?.options[correction.option]}"`
  })
  return [
    `Corrections to the plan of ${pageData.story.key} (plan ${pageData.planHash.slice(0, SHORT_HASH_LENGTH)}):`,
    ...lines,
    'Apply them to plan.json. My words go to developerDecisions unchanged; a leaf I corrected gets decidedBy "developer", and is named with --corrected when you render the plan again.',
  ].join("\n")
}

/**
 * The message by which the developer approves the plan, to paste in the conversation:
 * the page approves nothing by itself.
 * @param {{ story: { key: string }, planHash: string }} pageData
 * @param {string} authorization the sentence the developer agreed to, in the page's language
 * @returns {string}
 */
export const buildApprovalText = (pageData, authorization) =>
  [
    `I approve the plan of ${pageData.story.key} (plan ${pageData.planHash.slice(0, SHORT_HASH_LENGTH)}).`,
    `My authorization, in my own words: « ${authorization} »`,
  ].join("\n")
