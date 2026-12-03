// @ts-check
// The Follow view: the state of the plan as last known, the node the developer picked,
// and the drawing of each part of the screen from them. In a page given by a server the
// state arrives live; in a page written as a file it is the one the file holds.
import { describeSummary, isSameNode } from "./followCompose.mjs"
import { drawLegend } from "./followMarks.mjs"
import { drawNodePanel } from "./followNodePanel.mjs"
import { formatTimeForReader } from "./followProof.mjs"
import { drawQueue } from "./followQueue.mjs"
import { keep, readKeptList } from "./browserMemory.mjs"
import {
  drawFollowTree,
  drawTreeFilters,
  TREE_FILTERS,
  wireTreeArrows,
} from "./followTree.mjs"
import { getElement } from "./dom.mjs"
import { sendToInbox } from "./sendToInbox.mjs"

/** @typedef {import("../../lib/computeState.mjs").State} State */
/** @typedef {import("./followCompose.mjs").FollowNode} FollowNode */

/**
 * @typedef {object} FollowView
 * @property {import("../pageTexts.mjs").Translate} translate
 * @property {string} story the story's key
 * @property {boolean} isGivenByServer whether a server gave the page, and takes what
 *   the developer hands over; false for a page written as a file
 * @property {Record<string, import("./followCompose.mjs").MoveDraft>} moveDrafts what
 *   the developer prepared and has not handed over, per move as followCompose names it
 * @property {Record<string, MoveOutcome>} moveOutcomes what became of the last
 *   hand-over of each move
 * @property {(move: string, handOver: { item: import("../../lib/inbox.mjs").GivenItem, noteWhenKept: string, textToPaste: string }) => Promise<void>} handOverMove
 *   sends a move to the inbox, or shows the text to paste in the conversation when no
 *   server takes it
 * @property {import("./followProof.mjs").ProofWords} words
 * @property {string} mainBranch
 * @property {Record<string, string>} labelOfStep per step id of a leaf, its name in the
 *   page's language
 * @property {Record<string, string>} labelOfIntegrationStep the same for the steps of a
 *   feature branch
 * @property {Record<string, string>} doerOfStep per step id of a leaf, who does it:
 *   "agent", "ci", "orchestrator" or "developer"
 * @property {string[]} agentStepIds the steps of a leaf an agent does
 * @property {State | null} state null until a page given by a server received it
 * @property {string | null} problem why the server could not compute the state, when
 *   it last said so
 * @property {"snapshot" | "connecting" | "live" | "disconnected" | "refused"} connection
 *   `snapshot`: a page written as a file, which is not live. `connecting`: nothing
 *   received yet. `live`: the server was heard from. `disconnected`: the stream was
 *   cut. `refused`: the server was started again, with another token
 * @property {import("./followTree.mjs").TreeFilter[]} filters the display choices that
 *   are on, kept by the browser for this plan
 * @property {(filter: import("./followTree.mjs").TreeFilter, isOn: boolean) => void} setFilter
 * @property {FollowNode | null} pickedNode the node the panel shows
 * @property {(node: FollowNode | null) => void} pickNode picks a row of the tree, or
 *   lets go of it when it is the one picked; null lets go of whatever is picked
 * @property {(node: FollowNode) => void} showNode picks a node and brings its panel
 *   into view
 * @property {(eventName: string, data: any) => void} receiveEvent takes an event of the
 *   server's stream
 * @property {() => void} showCut the stream was cut; the page listens again
 * @property {() => void} showRefusal the server no longer knows the page's token: it
 *   was started again, and this page cannot listen to it
 */

/**
 * @typedef {object} MoveOutcome
 * @property {boolean} isKept whether the inbox holds the move; it then shows as sent
 *   until the server's next state says what became of it
 * @property {string} note what the panel says of the hand-over
 * @property {string | null} textToPaste the text for the conversation, when no server
 *   took the move
 */

/**
 * @param {FollowView} view
 * @returns {"snapshot" | "connecting" | "live" | "stale" | "disconnected" | "refused"} what the
 *   pill of the header says: `stale` when the server is heard but GitHub is not
 */
function findLiveness({ connection, state }) {
  if (connection !== "live") return connection
  if (!state) return "connecting"
  return state.sources.github.error === null ? "live" : "stale"
}

/**
 * @param {FollowView} view
 * @returns {string | null} what the banner of the view says is wrong; null when nothing is
 */
function describeWhatIsWrong({ state, problem, translate, words }) {
  if (problem !== null) return translate("follow.problem", { problem })
  const github = state?.sources.github
  if (!github || github.error === null) return null
  const retryAt = words.formatTime(/** @type {string} */ (github.retryAt))
  return github.readAt === null
    ? translate("follow.githubNeverRead", { error: github.error, retryAt })
    : translate("follow.githubError", {
        error: github.error,
        readAt: words.formatTime(github.readAt),
        retryAt,
      })
}

/**
 * @param {import("../../lib/planPage.mjs").PageData} pageData
 * @param {import("../pageTexts.mjs").PageLanguage} language the one the page is read in
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {FollowView}
 */
export function showFollowView(pageData, language, translate) {
  const { follow } = pageData
  // The page's title without the count of what waits for the developer.
  const pageTitle = document.title
  const filtersKey = `pr-tree.followFilters.${pageData.story.key}`
  const followView = getElement("follow-view")
  /** @returns {Element[]} what the keyboard can reach in the view */
  const listControlsOfView = () => [
    ...followView.querySelectorAll("button, a, input, textarea"),
  ]
  const serverInbox =
    follow.token === null
      ? null
      : { story: pageData.story.key, token: follow.token }
  // One hand-over at a time: a second click while the server answers sends nothing.
  let isHandingOver = false

  /** Draws what frames the view: the pill, what is wrong, the summary, the title. */
  function drawFrame() {
    const { state } = view
    const liveness = findLiveness(view)
    getElement("live-pill").className = `live-pill ${liveness}`
    getElement("live-text").textContent = translate(`live.${liveness}`, {
      time: state ? view.words.formatTime(state.generatedAt) : "",
    })
    const whatIsWrong = describeWhatIsWrong(view)
    const banner = getElement("follow-banner")
    banner.hidden = whatIsWrong === null
    banner.textContent = whatIsWrong
    getElement("follow-summary").textContent = state
      ? describeSummary(state, translate)
      : translate("follow.loading")
    const queueCount = state?.developerQueue.length
    document.title = queueCount ? `(${queueCount}) ${pageTitle}` : pageTitle
  }

  function draw() {
    drawFrame()
    // What the keyboard is on is drawn again: the keyboard stays at the same place,
    // and the caret where it was in a field being typed in.
    const focused = /** @type {HTMLTextAreaElement} */ (document.activeElement)
    const focusedPosition = listControlsOfView().indexOf(focused)
    const caret = focused.matches("textarea")
      ? /** @type {const} */ ([focused.selectionStart, focused.selectionEnd])
      : null
    drawQueue(view)
    drawFollowTree(view)
    drawNodePanel(view)
    const controlDrawnAgain = /** @type {HTMLTextAreaElement | undefined} */ (
      listControlsOfView()[focusedPosition]
    )
    controlDrawnAgain?.focus()
    if (caret && controlDrawnAgain?.matches("textarea"))
      controlDrawnAgain.setSelectionRange(...caret)
  }

  /**
   * Shows the text of a move for the developer to paste in the conversation, selected,
   * and copies it when the browser lets a page do so.
   * @param {string} move
   * @param {string} note
   * @param {string} textToPaste
   */
  async function offerMoveToPaste(move, note, textToPaste) {
    view.moveOutcomes[move] = { isKept: false, note, textToPaste }
    draw()
    const fieldOfText = /** @type {HTMLTextAreaElement} */ (
      [...followView.querySelectorAll("textarea[data-text-of-move]")].find(
        (field) => field.getAttribute("data-text-of-move") === move,
      )
    )
    fieldOfText.select()
    try {
      await navigator.clipboard.writeText(textToPaste)
    } catch {
      // The browser keeps the clipboard from a page opened from a file: the text stays
      // selected in its field, for the developer to copy.
    }
  }

  /** @type {FollowView} */
  const view = {
    translate,
    story: pageData.story.key,
    isGivenByServer: serverInbox !== null,
    moveDrafts: {},
    moveOutcomes: {},
    async handOverMove(move, { item, noteWhenKept, textToPaste }) {
      if (!serverInbox)
        return offerMoveToPaste(move, translate("move.paste"), textToPaste)
      if (isHandingOver) return
      isHandingOver = true
      const outcome = await sendToInbox(serverInbox, [item])
      isHandingOver = false
      if (!outcome.isKept && outcome.refusal === null)
        return offerMoveToPaste(
          move,
          translate("handOver.unreachable"),
          textToPaste,
        )
      if (outcome.isKept) delete view.moveDrafts[move]
      view.moveOutcomes[move] = {
        isKept: outcome.isKept,
        note: outcome.isKept
          ? noteWhenKept
          : translate("handOver.refused", {
              reason: /** @type {string} */ (outcome.refusal),
            }),
        textToPaste: null,
      }
      draw()
    },
    words: {
      translate,
      formatTime: (isoTime) => formatTimeForReader(isoTime, language),
    },
    mainBranch: follow.mainBranch,
    labelOfStep: Object.fromEntries(
      follow.steps.map((step) => [step.id, step.label[language]]),
    ),
    labelOfIntegrationStep: Object.fromEntries(
      follow.integrationSteps.map((step) => [step.id, step.label[language]]),
    ),
    doerOfStep: Object.fromEntries(
      follow.steps.map((step) => [step.id, step.doneBy]),
    ),
    agentStepIds: follow.steps
      .filter((step) => step.doneBy === "agent")
      .map((step) => step.id),
    state: follow.state,
    problem: null,
    connection: follow.token === null ? "snapshot" : "connecting",
    filters: readKeptList(filtersKey).filter((kept) =>
      TREE_FILTERS.includes(kept),
    ),
    setFilter(filter, isOn) {
      view.filters = TREE_FILTERS.filter((knownFilter) =>
        knownFilter === filter ? isOn : view.filters.includes(knownFilter),
      )
      keep(filtersKey, JSON.stringify(view.filters))
      draw()
    },
    pickedNode: null,
    pickNode(node) {
      view.pickedNode = isSameNode(view.pickedNode, node) ? null : node
      draw()
    },
    showNode(node) {
      view.pickedNode = node
      draw()
      getElement("follow-panel").scrollIntoView({ block: "nearest" })
    },
    receiveEvent(eventName, data) {
      view.connection = "live"
      // A heartbeat changes nothing of what is drawn but the pill.
      if (eventName === "heartbeat") return drawFrame()
      if (eventName === "state") {
        view.state = data
        view.problem = null
        // The state says what became of the moves the inbox holds.
        view.moveOutcomes = Object.fromEntries(
          Object.entries(view.moveOutcomes).filter(
            ([, outcome]) => !outcome.isKept,
          ),
        )
      } else view.problem = data.problem
      draw()
    },
    showCut() {
      view.connection = "disconnected"
      drawFrame()
    },
    showRefusal() {
      view.connection = "refused"
      drawFrame()
    },
  }

  if (follow.plansIndexHref !== null) {
    const plansLink = /** @type {HTMLAnchorElement} */ (
      getElement("plans-link")
    )
    plansLink.href = follow.plansIndexHref
    plansLink.hidden = false
  }
  drawLegend(translate)
  drawTreeFilters(view)
  wireTreeArrows()
  draw()
  return view
}
