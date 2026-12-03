// @ts-check
// How a page given by a server hands over what the developer decided in it: the items
// go to the inbox of the plan, where the orchestrator finds them.

/**
 * @typedef {object} ServerInbox the inbox a page given by a server writes to
 * @property {string} story the story's key
 * @property {string} token the server's, which every request carries
 */
/**
 * @typedef {{ isKept: true } | { isKept: false, refusal: string | null }} SendOutcome
 * `isKept`: the inbox holds every item sent. `refusal`: why the server kept none, in
 * its own words; null when the server could not be reached or answered something else
 * than its own refusal.
 */

/**
 * @param {ServerInbox} serverInbox
 * @param {import("../../lib/inbox.mjs").GivenItem[]} items kept together or not at all
 * @returns {Promise<SendOutcome>}
 */
export async function sendToInbox({ story, token }, items) {
  try {
    const answer = await fetch(`/api/plans/${story}/inbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Pr-Tree-Token": token },
      body: JSON.stringify(items),
    })
    if (answer.ok) return { isKept: true }
    const { error } = await answer.json()
    return { isKept: false, refusal: typeof error === "string" ? error : null }
  } catch {
    return { isKept: false, refusal: null }
  }
}
