// @ts-check
// The server of a clone: it shows the plans of .pr-tree/local/plans to the developer's
// browser, on this machine only. It runs no model and starts no agent. It answers reads,
// and two writes: POST /api/plans/<story>/inbox keeps what the developer decided in the
// page as inbox items, which the orchestrator acts on; POST
// /api/preferences/agents-at-a-time sets in this clone's preferences how many agents may
// work at the same time. Reading a story's state keeps
// what GitHub answered (github.json): nothing else is written.
import crypto from "node:crypto"
import http from "node:http"
import { CommandFailure } from "../lib/commandFailure.mjs"
import {
  listStoriesWithPlan,
  locatePlanFolder,
  readPlan,
} from "../lib/plan.mjs"
import { addFollowToPageData, readPlanPageData } from "../lib/planPage.mjs"
import { readSettings } from "../lib/settings.mjs"
import { buildStandalonePage } from "../lib/standalonePage.mjs"
import { buildPlansIndexPage } from "./plansIndexPage.mjs"
import {
  answerApiRequest,
  answerError,
  isImageAddress,
  isWrittenAddress,
  listPlans,
} from "./routes.mjs"
import { drawToken, LOCAL_ADDRESS, TOKEN_HEADER } from "./serverFile.mjs"
import { createStateFeeds } from "./stateFeeds.mjs"

/** What every answer carries: nothing is kept by the browser nor sent on to other sites. */
const HEADERS_OF_EVERY_ANSWER = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
}

/**
 * @param {unknown} given what a request gave as the token
 * @param {string} token
 */
function isRightToken(given, token) {
  const givenBytes = Buffer.from(typeof given === "string" ? given : "")
  const tokenBytes = Buffer.from(token)
  return (
    givenBytes.length === tokenBytes.length &&
    crypto.timingSafeEqual(givenBytes, tokenBytes)
  )
}

/**
 * @param {string} word a part of an address, between two slashes
 * @returns {string} the word decoded; "" when it is not well formed, which names nothing
 */
function decodeIfWellFormed(word) {
  try {
    return decodeURIComponent(word)
  } catch {
    return ""
  }
}

// What a page sends is a few lines of the developer's words.
const LARGEST_SENT_BYTES = 64 * 1024

/**
 * @param {http.IncomingMessage} request a request that writes
 * @returns {Promise<{ content: unknown } | { refusal: import("./routes.mjs").Answer }>}
 *   what it carries, read as JSON; or why it is not taken
 */
async function readSentJson(request) {
  /** @type {Buffer[]} */
  const chunks = []
  let byteCount = 0
  for await (const chunk of request) {
    byteCount += chunk.length
    if (byteCount > LARGEST_SENT_BYTES)
      return { refusal: answerError(413, "What is sent is too large.") }
    chunks.push(chunk)
  }
  try {
    return { content: JSON.parse(Buffer.concat(chunks).toString("utf8")) }
  } catch {
    return { refusal: answerError(400, "What is sent is not JSON.") }
  }
}

/**
 * The page of a story: the one the address names with "story", else the clone's only
 * one. Without a story named, a clone with several plans answers with their list.
 * @param {string} mainCheckout
 * @param {string | null} storyAsked
 * @param {string} token the server's, which the page's own requests carry
 * @returns {import("./routes.mjs").Answer}
 */
function answerPage(mainCheckout, storyAsked, token) {
  const stories = listStoriesWithPlan(mainCheckout)
  if (storyAsked === null && stories.length > 1)
    return {
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: buildPlansIndexPage({
        language: readSettings(mainCheckout).language,
        plans: listPlans({ mainCheckout }),
        token,
      }),
    }
  const story = storyAsked ?? stories[0]
  if (!stories.includes(story))
    return answerError(
      404,
      storyAsked === null
        ? "This clone has no plan yet: start one with pr-tree plan init <story>."
        : `No plan for the story "${storyAsked}".`,
    )
  const planFolder = locatePlanFolder(mainCheckout, story)
  const settings = readSettings(mainCheckout)
  return {
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: buildStandalonePage({
      projectLanguage: settings.language,
      pageData: addFollowToPageData({
        planPageData: readPlanPageData({
          story,
          planFolder,
          plan: readPlan(planFolder),
          settings,
        }),
        settings,
        // The page receives the state from the server once it listens.
        state: null,
        token,
        plansIndexHref:
          stories.length > 1 ? `/?t=${encodeURIComponent(token)}` : null,
      }),
    }),
  }
}

/**
 * Starts the server of a clone.
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.homeFolder the developer's home folder
 * @param {number} input.port the port to listen on; 0 for any free one
 * @param {boolean} input.canTryNextPorts whether a taken port makes the next ones be
 *   tried, or the start fail
 * @param {string} [input.token] what every request must carry; drawn when none is
 *   given
 * @param {number} [input.refreshMs] how often the state of a story a page listens to is
 *   computed again
 * @param {number} [input.heartbeatMs] how often a listening page is told the server is alive
 * @param {number} [input.reuseMs] how long a state that was just computed answers the
 *   requests that ask for it
 * @returns {Promise<{ port: number, token: string, stop: () => Promise<void> }>}
 * @throws {NodeJS.ErrnoException} when no port could be listened on
 */
export async function startServer({
  mainCheckout,
  homeFolder,
  port,
  canTryNextPorts,
  token = drawToken(),
  refreshMs = 10_000,
  heartbeatMs = 15_000,
  reuseMs = 1000,
}) {
  const stateFeeds = createStateFeeds({
    mainCheckout,
    homeFolder,
    refreshMs,
    heartbeatMs,
    reuseMs,
  })
  let listenedPort = port

  /**
   * @param {http.IncomingMessage} request
   * @returns {Promise<import("./routes.mjs").Answer | import("./routes.mjs").EventStream>}
   */
  async function answerRequest(request) {
    // A page of another site that reached this server under a name of its own is
    // refused: its requests name that site as the host.
    const allowedHosts = [LOCAL_ADDRESS, "localhost"].map(
      (name) => `${name}:${listenedPort}`,
    )
    if (!allowedHosts.includes(String(request.headers.host)))
      return answerError(403, "This server answers on this machine only.")
    const address = new URL(
      /** @type {string} */ (request.url),
      `http://${request.headers.host}`,
    )
    const [, api, ...words] = address.pathname
      .split("/")
      .map(decodeIfWellFormed)
    const isWrite =
      request.method === "POST" && api === "api" && isWrittenAddress(words)
    if (request.method !== "GET" && !isWrite)
      return answerError(405, "This server answers reads only.")
    const isPage = address.pathname === "/"
    const tokenInHeader = request.headers[TOKEN_HEADER]
    // The page shows an image by its address, in an <img> or in a tab of its own:
    // neither can send a header, so the address carries the token, as the page's does.
    const isTokenInAddress =
      isPage ||
      (tokenInHeader === undefined && api === "api" && isImageAddress(words))
    const givenToken = isTokenInAddress
      ? address.searchParams.get("t")
      : tokenInHeader
    if (!isRightToken(givenToken, token))
      return answerError(
        401,
        "The token is missing or is not this server's: open the address pr-tree serve printed.",
      )
    if (isPage)
      return answerPage(mainCheckout, address.searchParams.get("story"), token)
    if (api !== "api") return answerError(404, "Nothing at this address.")
    const context = { mainCheckout, homeFolder, stateFeeds }
    if (!isWrite) return answerApiRequest(words, context)
    // What is written is JSON, said so: a form of another site cannot send that.
    if (!/^application\/json\b/.test(String(request.headers["content-type"])))
      return answerError(415, "What is sent must be JSON, and say so.")
    const sent = await readSentJson(request)
    return "refusal" in sent
      ? sent.refusal
      : answerApiRequest(words, context, sent.content)
  }

  const server = http.createServer(async (request, response) => {
    /** @type {import("./routes.mjs").Answer | import("./routes.mjs").EventStream} */
    let answer
    try {
      answer = await answerRequest(request)
    } catch (error) {
      // A plan or a settings file that is refused says why; anything else is a mistake
      // of the code, whose details stay in the server's terminal.
      if (error instanceof CommandFailure)
        answer = answerError(409, error.message)
      else {
        console.error(error)
        answer = answerError(500, "The server failed: see its terminal.")
      }
    }
    if ("listen" in answer) {
      response.writeHead(200, {
        ...HEADERS_OF_EVERY_ANSWER,
        "Content-Type": "text/event-stream; charset=utf-8",
      })
      const leave = answer.listen((eventName, data) =>
        response.write(
          `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`,
        ),
      )
      response.on("close", leave)
      return
    }
    response.writeHead(answer.status, {
      ...HEADERS_OF_EVERY_ANSWER,
      "Content-Type": answer.contentType,
    })
    response.end(answer.body)
  })

  /** @param {number} portToTry */
  const listen = (portToTry) =>
    /** @type {Promise<void>} */ (
      new Promise((resolve, reject) => {
        server.once("error", reject)
        server.listen(portToTry, LOCAL_ADDRESS, () => {
          server.off("error", reject)
          resolve()
        })
      })
    )
  for (let attempt = 0; ; attempt += 1)
    try {
      await listen(port + attempt)
      break
    } catch (error) {
      const isPortTaken =
        /** @type {NodeJS.ErrnoException} */ (error).code === "EADDRINUSE"
      if (!isPortTaken || !canTryNextPorts) throw error
    }
  listenedPort = /** @type {import("node:net").AddressInfo} */ (
    server.address()
  ).port

  return {
    port: listenedPort,
    token,
    async stop() {
      server.closeAllConnections()
      await Promise.all([
        new Promise((resolve) => server.close(resolve)),
        stateFeeds.stop(),
      ])
    },
  }
}
