// @ts-check
// A stand-in for the server of a page that writes to the inbox: what it was asked, and
// the answers a test makes it give.

/**
 * When the stand-in says it kept what it was sent: after the fixtures' states were
 * computed, which so do not hold it.
 */
export const KEPT_AT = "2026-11-27T09:00:05.000Z"

/**
 * A stand-in for the server. Its stream of events gives the states it was told to give,
 * then stays open and silent.
 * @param {object} input
 * @param {(number | { error: string } | "unreachable" | "not-json")[]} input.inboxAnswers
 *   per request to the inbox: the status of an answer that keeps the items, the
 *   server's refusal, a server that cannot be reached, or an answer that is not the
 *   server's own
 * @param {import("../../scripts/lib/computeState.mjs").State[]} [input.states]
 */
export function buildServerStandIn({ inboxAnswers, states = [] }) {
  /** @type {{ address: string, method: string, token: string, contentType: string, items: unknown }[]} */
  const inboxRequests = []
  /** @type {typeof fetch} */
  const fetchOfPage = async (address, options) => {
    if (String(address).endsWith("/events")) {
      const encoder = new TextEncoder()
      return new Response(
        new ReadableStream({
          start(controller) {
            for (const state of states)
              controller.enqueue(
                encoder.encode(
                  `event: state\ndata: ${JSON.stringify(state)}\n\n`,
                ),
              )
          },
        }),
      )
    }
    const headers = /** @type {Record<string, string>} */ (options?.headers)
    inboxRequests.push({
      address: String(address),
      method: String(options?.method),
      token: headers["X-Pr-Tree-Token"],
      contentType: headers["Content-Type"],
      items: JSON.parse(String(options?.body)),
    })
    const answer = inboxAnswers.shift()
    if (answer === "unreachable" || answer === undefined)
      throw new TypeError("fetch failed")
    if (answer === "not-json") return new Response("<html>", { status: 502 })
    return typeof answer === "number"
      ? Response.json({ ids: [], at: KEPT_AT }, { status: answer })
      : Response.json(answer, { status: 409 })
  }
  return { inboxRequests, fetch: fetchOfPage }
}

/**
 * Lets the page take the server's answers and draw what they change.
 * @param {import("./pageDom.mjs").OpenedPage} page
 */
export const letThePageRead = async (page) => {
  for (let turn = 0; turn < 20; turn += 1) await page.settle()
}
