// @ts-check
// A page given by a server: it listens to the server's events, draws each state it
// receives, says when the stream is cut and listens again.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"

process.env.TZ = "UTC"

const BROKEN_STREAM = ""

/**
 * A stand-in for the server: each request of the page takes the next answer.
 * @param {(string[] | number | "unreachable")[]} answers per request: the pieces of
 *   text the stream gives before it is cut, the status of a refusal, or a server that
 *   cannot be reached
 */
function buildServerStandIn(answers) {
  /** @type {{ address: string, token: string }[]} */
  const requests = []
  /** @type {typeof fetch} */
  const fetchOfPage = async (address, options) => {
    requests.push({
      address: String(address),
      token: /** @type {Record<string, string>} */ (options?.headers)[
        "X-Pr-Tree-Token"
      ],
    })
    const answer = answers.shift()
    if (answer === "unreachable" || answer === undefined)
      throw new TypeError("fetch failed")
    if (typeof answer === "number")
      return new Response(null, { status: answer })
    const encoder = new TextEncoder()
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const piece of answer) controller.enqueue(encoder.encode(piece))
          // A stream whose last piece is the broken one fails instead of ending.
          if (answer.at(-1) === BROKEN_STREAM)
            controller.error(new Error("the connection was reset"))
          else controller.close()
        },
      }),
    )
  }
  return { requests, fetch: fetchOfPage }
}

/**
 * @param {string} eventName
 * @param {object} data
 * @returns {string} the event as the server writes it in its stream
 */
const writeEvent = (eventName, data) =>
  `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`

test("a page given by a server draws each state it receives, says what is wrong, and listens again after a cut", async (testContext) => {
  testContext.mock.timers.enable({ apis: ["setTimeout"] })
  const state = buildFollowedState()
  const stateEvent = writeEvent("state", state)
  const server = buildServerStandIn([
    // The first state comes in two pieces, then a heartbeat; the stream is cut.
    [
      stateEvent.slice(0, 500),
      stateEvent.slice(500) + writeEvent("heartbeat", {}),
    ],
    "unreachable",
    // The server fails, then its stream breaks before it gave anything.
    503,
    [BROKEN_STREAM],
    [
      writeEvent("problem", { problem: "plan.json is refused" }),
      writeEvent("state", {
        ...state,
        generatedAt: "2026-11-27T09:00:10.000Z",
        sources: {
          github: {
            readAt: null,
            error: "gh: not logged in",
            retryAt: "2026-11-27T09:01:10.000Z",
          },
        },
      }),
    ],
    // The server was started again: its token is another one.
    401,
  ])
  const page = await openPage({
    pageData: buildFollowPageData({ state: null, token: "the-token" }),
    fetch: server.fetch,
  })
  // Before anything is received.
  const readPill = () => [
    page.get("live-pill").className,
    page.get("live-text").textContent,
  ]
  const letThePageRead = async () => {
    for (let turn = 0; turn < 20; turn += 1) await page.settle()
  }
  assert.deepEqual(readPill(), ["live-pill connecting", "Connexion…"])
  assert.equal(page.get("follow-summary").textContent, "Lecture de l'état…")
  assert.deepEqual(
    [
      page.findAll("#follow-tree tr").length,
      page.get("queue-empty").hidden,
      page.document.title,
    ],
    [0, true, "Arbre des PRs — NC-1499"],
  )

  await letThePageRead()
  assert.deepEqual(server.requests[0], {
    address: "/api/plans/NC-1499/events",
    token: "the-token",
  })
  assert.equal(page.findAll("#follow-tree tr[data-followed-leaf]").length, 3)
  assert.equal(page.document.title, "(2) Arbre des PRs — NC-1499")
  // The stream was cut after the heartbeat.
  assert.deepEqual(readPill(), [
    "live-pill disconnected",
    "Déconnecté · nouvel essai en cours",
  ])
  page.find('tr[data-followed-leaf="3"] .node-pick').click()

  // The server cannot be reached: the page waits, then listens again.
  for (const requestCount of [2, 3, 4, 5]) {
    testContext.mock.timers.tick(3000)
    await letThePageRead()
    assert.equal(server.requests.length, requestCount)
  }
  // The problem was shown, then the state that followed took its place; what was
  // picked stays picked.
  assert.equal(
    page.get("follow-banner").textContent,
    "GitHub n'a pas pu être lu (gh: not logged in) : rien n'est connu des PR. Nouvel essai le 27/11/2026 09:01:10.",
  )
  assert.equal(
    page.find("#follow-panel h2").textContent,
    "3 · History leftovers",
  )

  // The token is refused: the page says what to do, and stops listening.
  testContext.mock.timers.tick(3000)
  await letThePageRead()
  assert.equal(server.requests.length, 6)
  assert.deepEqual(readPill(), [
    "live-pill refused",
    "Serveur redémarré : rouvre l'adresse affichée par pr-tree serve",
  ])
  testContext.mock.timers.tick(3000)
  await letThePageRead()
  assert.equal(server.requests.length, 6)
})

test("a live page says so while the server is heard, that GitHub is not read, and why a state cannot be computed", async (testContext) => {
  testContext.mock.timers.enable({ apis: ["setTimeout"] })
  const state = buildFollowedState()
  /** @type {ReadableStreamDefaultController<Uint8Array> | undefined} */
  let stream
  const encoder = new TextEncoder()
  /** @type {typeof fetch} */
  const fetchOfPage = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          stream = controller
        },
      }),
    )
  const page = await openPage({
    pageData: buildFollowPageData({ state: null, token: "the-token" }),
    fetch: fetchOfPage,
  })
  /**
   * @param {string} eventName
   * @param {object} data
   */
  const receive = async (eventName, data) => {
    stream?.enqueue(encoder.encode(writeEvent(eventName, data)))
    for (let turn = 0; turn < 20; turn += 1) await page.settle()
    return [page.get("live-pill").className, page.get("live-text").textContent]
  }
  await page.settle()
  // Heard from, with no state yet.
  assert.deepEqual(await receive("heartbeat", {}), [
    "live-pill connecting",
    "Connexion…",
  ])
  assert.deepEqual(await receive("state", state), [
    "live-pill live",
    "En direct · relevé le 27/11/2026 09:00:00",
  ])
  // A heartbeat draws nothing again; a new state does, and the keyboard stays where
  // it was: on the second card of what waits for the developer.
  const cardBefore = page.findAll(".queue-item")[1]
  cardBefore.focus()
  await receive("heartbeat", {})
  assert.equal(page.document.activeElement, cardBefore)
  await receive("state", { ...state, generatedAt: "2026-11-27T09:00:10.000Z" })
  assert.notEqual(page.findAll(".queue-item")[1], cardBefore)
  assert.equal(page.document.activeElement, page.findAll(".queue-item")[1])
  assert.deepEqual(
    await receive("problem", { problem: "plan.json is refused" }),
    ["live-pill live", "En direct · relevé le 27/11/2026 09:00:10"],
  )
  assert.equal(
    page.get("follow-banner").textContent,
    "L'état ne peut pas être calculé : plan.json is refused",
  )
  const githubNotRead = {
    ...state,
    sources: {
      github: {
        readAt: "2026-11-27T08:55:00.000Z",
        error: "gh: HTTP 502",
        retryAt: "2026-11-27T09:01:00.000Z",
      },
    },
  }
  assert.deepEqual(await receive("state", githubNotRead), [
    "live-pill stale",
    "GitHub illisible · relevé le 27/11/2026 09:00:00",
  ])
  // The server stops: the page's token will be refused by the next one.
  stream?.close()
  for (let turn = 0; turn < 20; turn += 1) await page.settle()
  assert.equal(page.get("live-pill").className, "live-pill disconnected")
})

test("a page given by a server that lists several plans links back to them", async () => {
  /** @type {typeof fetch} */
  const neverAnswers = () => new Promise(() => {})
  const openServedPage = (/** @type {boolean} */ hasOtherPlans) =>
    openPage({
      pageData: buildPageData({ token: "the token", hasOtherPlans }),
      fetch: neverAnswers,
    })
  const readPlansLink = (
    /** @type {Awaited<ReturnType<typeof openPage>>} */ page,
  ) => [
    page.get("plans-link").hidden,
    page.get("plans-link").getAttribute("href"),
    page.get("plans-link").textContent,
  ]
  assert.deepEqual(readPlansLink(await openServedPage(true)), [
    false,
    "/?t=the%20token",
    "← Tous les plans",
  ])
  assert.deepEqual(readPlansLink(await openServedPage(false)), [
    true,
    null,
    "← Tous les plans",
  ])
})
