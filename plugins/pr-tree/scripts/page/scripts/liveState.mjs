// @ts-check
// How a page given by a server follows its story: it listens to the server's stream of
// events, and listens again after a cut. The token goes in a header, which is why the
// stream is read with fetch.
// TODO: a stream that stays open and silent is not taken for cut: the server's
// heartbeats are not counted.

/** How long the page waits before it listens again, once the stream was cut. */
const WAIT_BEFORE_LISTENING_AGAIN_MS = 3000
// What the server answers to a token that is not its own: it was started again since
// the page was opened, and this page can no longer listen to it.
const STATUS_OF_REFUSED_TOKEN = 401

/**
 * Opens the stream of a story's events.
 * @param {string} story
 * @param {string} token
 * @returns {Promise<{ status: number, readNextText: () => Promise<string | null> }>}
 *   the status of the server's answer, 0 when it could not be reached; and what gives
 *   the next piece of the stream as text, null once the stream is cut
 */
async function openEventStream(story, token) {
  try {
    const answer = await fetch(`/api/plans/${story}/events`, {
      headers: { "X-Pr-Tree-Token": token },
    })
    const reader = answer.ok && answer.body ? answer.body.getReader() : null
    const decoder = new TextDecoder()
    return {
      status: answer.status,
      async readNextText() {
        try {
          const { done, value } =
            await /** @type {NonNullable<typeof reader>} */ (reader).read()
          return done ? null : decoder.decode(value, { stream: true })
        } catch {
          return null
        }
      },
    }
  } catch {
    return { status: 0, readNextText: async () => null }
  }
}

/**
 * Listens to the events of a story until the server refuses the page's token.
 * @param {object} input
 * @param {string} input.story
 * @param {string} input.token
 * @param {(eventName: string, data: any) => void} input.onEvent called with each event:
 *   "state", "problem" or "heartbeat"
 * @param {() => void} input.onCut called each time the stream is cut or cannot be
 *   opened: the page then listens again
 * @param {() => void} input.onRefusal called when the server no longer knows the
 *   page's token
 * @returns {Promise<void>} ends with the refusal
 */
export async function listenToStoryEvents({
  story,
  token,
  onEvent,
  onCut,
  onRefusal,
}) {
  for (;;) {
    const stream = await openEventStream(story, token)
    if (stream.status === STATUS_OF_REFUSED_TOKEN) return onRefusal()
    let received = ""
    for (
      let text = await stream.readNextText();
      text !== null;
      text = await stream.readNextText()
    ) {
      received += text
      // An event is two lines, its name then its data, and ends with an empty line.
      const events = received.split("\n\n")
      received = /** @type {string} */ (events.pop())
      for (const event of events) {
        const [nameLine, dataLine] = event.split("\n")
        onEvent(
          nameLine.slice("event: ".length),
          JSON.parse(dataLine.slice("data: ".length)),
        )
      }
    }
    onCut()
    await new Promise((resolve) =>
      setTimeout(resolve, WAIT_BEFORE_LISTENING_AGAIN_MS),
    )
  }
}
