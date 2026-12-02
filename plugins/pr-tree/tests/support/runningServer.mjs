// @ts-check
// A server started in the test's own process on a free port, stopped when the test
// ends, and what a test asks it.
import http from "node:http"
import { startServer } from "../../scripts/server/server.mjs"
import { TOKEN_HEADER } from "../../scripts/server/serverFile.mjs"
import { useGithubStandInInThisProcess } from "./githubFixtures.mjs"

/**
 * @typedef {object} ServerAnswer
 * @property {number} status
 * @property {string} contentType
 * @property {string} body
 */

/**
 * @param {import("node:test").TestContext} testContext
 * @param {import("./temporaryRepo.mjs").TemporaryRepo} repo
 * @param {Partial<Parameters<typeof startServer>[0]>} [options]
 */
export async function startServerOfRepo(testContext, repo, options = {}) {
  // The server computes a state by running pr-tree, which must find the stand-in for gh.
  useGithubStandInInThisProcess(testContext, repo)
  const server = await startServer({
    mainCheckout: repo.root,
    homeFolder: repo.homeFolder,
    port: 0,
    canTryNextPorts: false,
    ...options,
  })
  testContext.after(() => server.stop())
  const origin = `http://127.0.0.1:${server.port}`
  /**
   * @param {string} address "/api/plans"
   * @param {object} [request]
   * @param {string | null} [request.token] null for a request without a token
   * @param {string} [request.method]
   * @param {string} [request.host] what the request names as the host
   * @param {string} [request.sent] what the request carries
   * @param {string} [request.contentType] what it says it carries, when it carries
   *   something
   * @returns {Promise<ServerAnswer>}
   */
  const ask = (
    address,
    {
      token = server.token,
      method = "GET",
      host = `127.0.0.1:${server.port}`,
      sent,
      contentType = "application/json",
    } = {},
  ) =>
    new Promise((resolve, reject) => {
      http
        .request(
          `${origin}${address}`,
          {
            method,
            // One connection per request: a kept connection is closed by the server
            // while a test runs a slow command, and the next request would fail on it.
            agent: false,
            headers: {
              host,
              ...(token !== null && { [TOKEN_HEADER]: token }),
              ...(sent !== undefined && { "content-type": contentType }),
            },
          },
          (response) => {
            /** @type {Buffer[]} */
            const chunks = []
            response.on("data", (chunk) => chunks.push(chunk))
            response.on("end", () =>
              resolve({
                status: /** @type {number} */ (response.statusCode),
                contentType: String(response.headers["content-type"]),
                body: Buffer.concat(chunks).toString("utf8"),
              }),
            )
          },
        )
        .on("error", reject)
        .end(sent)
    })
  return {
    ...server,
    origin,
    ask,
    /** @param {string} address */
    askJson: async (address) => JSON.parse((await ask(address)).body),
    /**
     * Listens to a story's events.
     * @param {string} story
     * @returns {{ readNextEvent: (eventName: string) => Promise<any>, namesOfEventsRead: string[], leave: () => void }}
     *   `readNextEvent`: the data of the next event of that name, the events of other
     *   names before it being passed over. `namesOfEventsRead`: the name of every event
     *   read so far, those passed over included
     */
    listenToEvents(story) {
      const abort = new AbortController()
      const answering = fetch(`${origin}/api/plans/${story}/events`, {
        headers: { [TOKEN_HEADER]: server.token },
        signal: abort.signal,
      })
      let received = ""
      /** @type {ReadableStreamDefaultReader<Uint8Array> | undefined} */
      let reader
      const decoder = new TextDecoder()
      /** @type {string[]} */
      const namesOfEventsRead = []
      return {
        namesOfEventsRead,
        leave: () => abort.abort(),
        async readNextEvent(eventName) {
          reader ??= /** @type {ReadableStream<Uint8Array>} */ (
            (await answering).body
          ).getReader()
          for (;;) {
            const endOfEvent = received.indexOf("\n\n")
            if (endOfEvent === -1) {
              const { value } = await reader.read()
              received += decoder.decode(value, { stream: true })
              continue
            }
            const [nameLine, dataLine] = received
              .slice(0, endOfEvent)
              .split("\n")
            received = received.slice(endOfEvent + 2)
            namesOfEventsRead.push(nameLine.slice("event: ".length))
            if (nameLine === `event: ${eventName}`)
              return JSON.parse(dataLine.slice("data: ".length))
          }
        },
      }
    },
  }
}
