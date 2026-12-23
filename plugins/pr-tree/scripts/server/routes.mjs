// @ts-check
// What the server answers to each address under /api: reads only. Every value a request
// gives is matched against what the clone holds before it names a file: a story against
// the plan folders, a leaf against the plan's leaves, an image against those registered.
import fs from "node:fs"
import path from "node:path"
import { findApprovalState } from "../lib/approval.mjs"
import { readBrief } from "../lib/briefFiles.mjs"
import {
  CONTENT_TYPE_OF_IMAGE_EXTENSION,
  locateBeforeCapture,
  locateQuestionImage,
} from "../lib/captures.mjs"
import {
  listStoriesWithPlan,
  locateLeafFolder,
  locatePlanFile,
  locatePlanFolder,
  readPlan,
  readPlanIfUsable,
} from "../lib/plan.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { keepGivenItems } from "../lib/inbox.mjs"
import { readPlanPageData } from "../lib/planPage.mjs"
import {
  readPreferences,
  readSettings,
  writeAgentsAtATime,
} from "../lib/settings.mjs"

/**
 * @typedef {object} Answer what the server sends back
 * @property {number} status the HTTP status: 200, 404…
 * @property {string} contentType
 * @property {string | Buffer} body
 */
/**
 * @typedef {object} EventStream an answer that stays open: the events of a story
 * @property {(send: import("./stateFeeds.mjs").SendEvent) => () => void} listen starts
 *   sending the events, and returns what to call when the page leaves
 */
/**
 * @typedef {object} RouteContext
 * @property {string} mainCheckout
 * @property {string} homeFolder the developer's home folder
 * @property {ReturnType<typeof import("./stateFeeds.mjs").createStateFeeds>} stateFeeds
 */

// What a registered file is served as when its extension is no image's: never as a page.
const CONTENT_TYPE_OF_UNKNOWN_FILE = "application/octet-stream"

/**
 * @param {unknown} content
 * @param {number} [status]
 * @returns {Answer}
 */
export const answerJson = (content, status = 200) => ({
  status,
  contentType: "application/json; charset=utf-8",
  body: JSON.stringify(content),
})

/**
 * @param {number} status
 * @param {string} reason one sentence a person can read
 * @returns {Answer} { error: reason }
 */
export const answerError = (status, reason) =>
  answerJson({ error: reason }, status)

const NOT_FOUND = answerError(404, "Nothing at this address.")

// The one route of a story that is written to, and never read.
const WRITTEN_STORY_ROUTE = "inbox"
// Where the page sets how many agents may work at the same time; written to, never read:
// the state of each plan says it.
const AGENTS_AT_A_TIME_ADDRESS = "preferences/agents-at-a-time"

/**
 * @param {string[]} words the address under /api, cut at its slashes
 * @returns {boolean} whether it is an address a request may write to
 */
export const isWrittenAddress = (words) =>
  (words.length === 3 &&
    words[0] === "plans" &&
    words[2] === WRITTEN_STORY_ROUTE) ||
  words.join("/") === AGENTS_AT_A_TIME_ADDRESS

// The route of a story that answers with the images registered for a leaf.
const IMAGES_STORY_ROUTE = "captures"
// What follows a leaf in the address of an image registered for its questions.
const QUESTION_IMAGES_WORD = "questions"

/**
 * @param {string[]} words the address under /api, cut at its slashes
 * @returns {boolean} whether it is the address of an image registered for a leaf, which
 *   the page shows by its address
 */
export const isImageAddress = (words) =>
  words[0] === "plans" && words[2] === IMAGES_STORY_ROUTE

// A page sends what the developer decided in one sitting: a handful of items.
const MOST_ITEMS_PER_REQUEST = 20

/**
 * The stories of the clone, each with where its plan stands.
 * @param {{ mainCheckout: string }} context
 * @returns {import("./plansIndexPage.mjs").ListedPlan[]}
 */
export function listPlans({ mainCheckout }) {
  return listStoriesWithPlan(mainCheckout).map((story) => {
    const planFolder = locatePlanFolder(mainCheckout, story)
    // One plan that cannot be read must not keep the others out of the list.
    const plan = readPlanIfUsable(planFolder)
    return plan
      ? {
          story,
          title: plan.story.title,
          isUsable: true,
          approval: findApprovalState(plan),
          leafCount: plan.leaves.length,
          changedAt: fs
            .statSync(locatePlanFile(planFolder))
            .mtime.toISOString(),
        }
      : { story, isUsable: false }
  })
}

/**
 * @param {string} planFolder
 * @param {string | undefined} leafId as a request gives it
 */
const isLeafOfPlan = (planFolder, leafId) =>
  readPlan(planFolder).leaves.some((leaf) => leaf.id === leafId)

/**
 * What a story's address answers, per word that follows the story. Each receives the
 * words after its own, and what is read of the story.
 * @type {Record<string, (words: string[], story: { story: string, planFolder: string, context: RouteContext, sent: unknown }) => Answer | EventStream | Promise<Answer>>}
 */
const ANSWER_OF_STORY_ROUTE = {
  // The one route that writes: what the developer decided in the page goes to the
  // inbox, where the orchestrator finds it.
  async [WRITTEN_STORY_ROUTE](_, { story, planFolder, context, sent }) {
    const itemsAsGiven = Array.isArray(sent) ? sent : [sent]
    if (
      itemsAsGiven.length === 0 ||
      itemsAsGiven.length > MOST_ITEMS_PER_REQUEST
    )
      return answerError(
        400,
        `A request holds 1 to ${MOST_ITEMS_PER_REQUEST} items, this one holds ${itemsAsGiven.length}.`,
      )
    const items = await keepGivenItems({
      itemsAsGiven,
      via: "page",
      settings: readSettings(context.mainCheckout),
      planFolder,
      plan: readPlan(planFolder),
      // Computed in a process of its own, as for the page: the server goes on
      // answering meanwhile.
      async readState() {
        const stateOrProblem = await context.stateFeeds.readState(story)
        if ("problem" in stateOrProblem)
          throw new CommandFailure(stateOrProblem.problem, EXIT_CODE_NOT_USABLE)
        return stateOrProblem.state
      },
    })
    // Not awaited: the page is answered at once, and told the new state when it is
    // computed.
    void context.stateFeeds.refreshAfterWrite(story)
    // `at`: a state computed from that moment on holds the items.
    return answerJson(
      { ids: items.map((item) => item.id), at: items[0].at },
      201,
    )
  },
  async state(words, { story, context }) {
    if (words.length) return NOT_FOUND
    const stateOrProblem = await context.stateFeeds.readState(story)
    return "state" in stateOrProblem
      ? answerJson(stateOrProblem.state)
      : answerError(409, stateOrProblem.problem)
  },
  events(words, { story, context }) {
    return words.length
      ? NOT_FOUND
      : { listen: (send) => context.stateFeeds.subscribe(story, send) }
  },
  plan(words, { story, planFolder, context }) {
    if (words.length) return NOT_FOUND
    return answerJson(
      readPlanPageData({
        story,
        planFolder,
        plan: readPlan(planFolder),
        settings: readSettings(context.mainCheckout),
      }),
    )
  },
  briefs([leafId, ...otherWords], { planFolder }) {
    const brief = isLeafOfPlan(planFolder, leafId)
      ? readBrief(planFolder, leafId)
      : ""
    return brief === "" || otherWords.length
      ? NOT_FOUND
      : { status: 200, contentType: "text/plain; charset=utf-8", body: brief }
  },
  // A "before" capture is named right after its leaf; an image of the leaf's
  // questions, after one more word.
  [IMAGES_STORY_ROUTE]([leafId, ...wordsAfterLeaf], { planFolder }) {
    const leafFolder = isLeafOfPlan(planFolder, leafId)
      ? locateLeafFolder(planFolder, leafId)
      : null
    const isImageOfQuestions =
      wordsAfterLeaf.length === 2 && wordsAfterLeaf[0] === QUESTION_IMAGES_WORD
    const fileName = /** @type {string} */ (wordsAfterLeaf.at(-1))
    const captureFile =
      leafFolder === null
        ? null
        : isImageOfQuestions
          ? locateQuestionImage(leafFolder, fileName)
          : wordsAfterLeaf.length === 1
            ? locateBeforeCapture(leafFolder, fileName)
            : null
    return captureFile
      ? {
          status: 200,
          contentType:
            CONTENT_TYPE_OF_IMAGE_EXTENSION[
              path.extname(captureFile).toLowerCase()
            ] ?? CONTENT_TYPE_OF_UNKNOWN_FILE,
          body: fs.readFileSync(captureFile),
        }
      : NOT_FOUND
  },
}

/**
 * @param {string[]} words the address under /api, cut at its slashes and decoded:
 *   ["plans", "NC-1499", "state"]
 * @param {RouteContext} context
 * @param {unknown} [sent] what a request that writes carries, read from its JSON;
 *   undefined for a request that reads
 * @returns {Promise<Answer | EventStream>}
 * @throws {import("../lib/commandFailure.mjs").CommandFailure} when a settings file, a
 *   plan or an inbox item is refused
 */
export async function answerApiRequest(words, context, sent) {
  const { mainCheckout, homeFolder } = context
  const [resource, story, storyRoute, ...otherWords] = words
  // The inbox of a story is written to, never read through the server; so is the
  // number of agents at a time.
  if (sent === undefined && isWrittenAddress(words))
    return answerError(405, "This address is written to, not read.")
  if (words.join("/") === AGENTS_AT_A_TIME_ADDRESS) {
    const agentsAtATime = writeAgentsAtATime(
      mainCheckout,
      typeof sent === "object" && sent !== null
        ? /** @type {{ agentsAtATime?: unknown }} */ (sent).agentsAtATime
        : undefined,
    )
    // Not awaited: the pages are told their new state when it is computed.
    void context.stateFeeds.refreshEveryStoryAfterWrite()
    return answerJson({ agentsAtATime })
  }
  if (resource === "settings" && words.length === 1) {
    const settings = readSettings(mainCheckout)
    return answerJson({
      settings,
      preferences: readPreferences(mainCheckout, homeFolder, settings),
    })
  }
  if (resource !== "plans") return NOT_FOUND
  if (words.length === 1) return answerJson(listPlans(context))
  if (
    !listStoriesWithPlan(mainCheckout).includes(story) ||
    !Object.hasOwn(ANSWER_OF_STORY_ROUTE, storyRoute)
  )
    return NOT_FOUND
  return ANSWER_OF_STORY_ROUTE[storyRoute](otherWords, {
    story,
    planFolder: locatePlanFolder(mainCheckout, story),
    context,
    sent,
  })
}
