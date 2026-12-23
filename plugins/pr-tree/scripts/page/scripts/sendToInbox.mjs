// @ts-check
// How the page hands over what the developer decided in it. A page given by a server
// sends it to the inbox of the plan, where the orchestrator finds it; a page written as
// a file, or whose server does not answer, gives it as a text to paste in the
// conversation.

/**
 * @typedef {object} HandOverOutcome what became of one hand-over
 * @property {string | null} keptAt when the inbox kept the items, as the server says it:
 *   a state computed from then on holds them. null when the inbox did not keep them
 * @property {string} note what the page says of it, in its language
 * @property {string | null} textToPaste the text for the conversation when no server
 *   took the items
 */
/**
 * @typedef {object} InboxHandOver
 * @property {boolean} isGivenByServer false for a page written as a file
 * @property {(items: import("../../lib/inbox.mjs").GivenItem[], texts: { noteWhenKept: string, textToPaste: string }) => Promise<HandOverOutcome | null>} handOver
 *   sends the items, kept together or not at all; null while an earlier hand-over
 *   waits for the server's answer, and nothing is sent then
 */

/**
 * @param {{ story: string, token: string }} serverInbox
 * @param {import("../../lib/inbox.mjs").GivenItem[]} items
 * @returns {Promise<{ keptAt: string } | { keptAt: null, refusal: string | null }>}
 *   `refusal`: why the server kept none, in its own words; null when the server could
 *   not be reached or answered something else than its own refusal
 */
async function sendToInbox({ story, token }, items) {
  try {
    const answer = await fetch(`/api/plans/${story}/inbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Pr-Tree-Token": token },
      body: JSON.stringify(items),
    })
    const { at, error } = await answer.json()
    if (answer.ok) return { keptAt: at }
    return { keptAt: null, refusal: typeof error === "string" ? error : null }
  } catch {
    return { keptAt: null, refusal: null }
  }
}

/**
 * @param {import("../../lib/planPage.mjs").PageData} pageData
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {InboxHandOver}
 */
export function createInboxHandOver(pageData, translate) {
  const { token } = pageData.follow
  const story = pageData.story.key
  // One hand-over at a time: a second click while the server answers sends nothing.
  let isWaitingForServer = false
  return {
    isGivenByServer: token !== null,
    async handOver(items, { noteWhenKept, textToPaste }) {
      if (token === null)
        return { keptAt: null, note: translate("handOver.paste"), textToPaste }
      if (isWaitingForServer) return null
      isWaitingForServer = true
      const answer = await sendToInbox({ story, token }, items)
      isWaitingForServer = false
      if (answer.keptAt !== null)
        return { keptAt: answer.keptAt, note: noteWhenKept, textToPaste: null }
      return answer.refusal === null
        ? {
            keptAt: null,
            note: translate("handOver.unreachable"),
            textToPaste,
          }
        : {
            keptAt: null,
            note: translate("handOver.refused", { reason: answer.refusal }),
            textToPaste: null,
          }
    },
  }
}

/**
 * @param {{ keptAt: string | null }} outcome
 * @param {import("../../lib/computeState.mjs").State | null} state
 * @returns {boolean} whether the state holds what the inbox kept: it was computed
 *   after the items were kept
 */
export const isKeptInState = ({ keptAt }, state) =>
  keptAt !== null && state !== null && state.generatedAt >= keptAt
