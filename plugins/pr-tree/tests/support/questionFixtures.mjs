// @ts-check
// A question a leaf's agent asked in its report, and the same once it is kept.

/** As the agent writes it in its report. */
export const ASKED_QUESTION = {
  id: "q1",
  text: "Keep the 24 columns on a phone?",
  options: ["Yes", "No, 12"],
  recommended: 1,
}

/**
 * @param {string} id the leaf's id and the question's rank: "4.2/1"
 * @param {import("../../scripts/lib/questions.mjs").Question["status"]} status
 * @returns {import("../../scripts/lib/questions.mjs").Question} the question as it is
 *   kept, without an answer
 */
export const buildQuestion = (id, status) => ({
  id,
  leaf: id.split("/")[0],
  launchAt: "2026-11-27T08:02:11.000Z",
  askedAt: "2026-11-27T08:30:00.000Z",
  text: ASKED_QUESTION.text,
  options: ASKED_QUESTION.options,
  recommended: 1,
  status,
})
