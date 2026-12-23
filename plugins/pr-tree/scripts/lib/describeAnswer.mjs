// @ts-check
// How the developer's answer to a question is said in words. In a file of its own, with
// nothing of Node: the page takes it too. Pure.

/**
 * @param {Pick<import("./questions.mjs").Question, "options" | "answer">} question an
 *   answered question
 * @returns {string} the developer's answer in words: the option they picked, then
 *   their own words
 */
export function describeAnswer({ options, answer }) {
  const { option, words } =
    /** @type {NonNullable<import("./questions.mjs").Question["answer"]>} */ (
      answer
    )
  return [
    ...(option === undefined ? [] : [options[option]]),
    ...(words === undefined ? [] : [words]),
  ].join(" — ")
}
