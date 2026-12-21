// @ts-check
// The Follow view: the state of the plan as last known, the node the developer picked,
// and the drawing of each part of the screen from them. In a page given by a server the
// state arrives live; in a page written as a file it is the one the file holds.
import { createAgentsAtATimeField } from "./agentsAtATime.mjs"
import { describeSummary, isSameNode } from "./followCompose.mjs"
import { drawLegend } from "./followMarks.mjs"
import { drawNodePanel } from "./followNodePanel.mjs"
import { formatTimeForReader } from "./followProof.mjs"
import { drawQuestionsView } from "./followQuestionsView.mjs"
import { drawQueue } from "./followQueue.mjs"
import { keep, readKeptList } from "./browserMemory.mjs"
import {
  drawFollowTree,
  drawTreeFilters,
  TREE_FILTERS,
  wireTreeArrows,
} from "./followTree.mjs"
import { getElement, selectAndCopy } from "./dom.mjs"
import { createInboxHandOver, isKeptInState } from "./sendToInbox.mjs"

/** @typedef {import("../../lib/computeState.mjs").State} State */
/** @typedef {import("./followCompose.mjs").FollowNode} FollowNode */

/**
 * @typedef {object} FollowView
 * @property {import("../pageTexts.mjs").Translate} translate
 * @property {string} story the story's key
 * @property {boolean} isGivenByServer whether a server gave the page, and takes what
 *   the developer hands over; false for a page written as a file
 * @property {Record<string, import("./followCompose.mjs").AnswerDraft>} answerDrafts
 *   per question of a leaf, the answer the developer prepares and has not handed over
 * @property {Record<string, string>} changesDrafts per leaf id, the changes the
 *   developer is writing and has not asked for
 * @property {import("./followCompose.mjs").WavePick | null} wavePick the leaves the
 *   developer ticked to launch; null while they left the wave's proposal as it is
 * @property {Record<string, import("./sendToInbox.mjs").HandOverOutcome>} handOverOutcomes
 *   per move, by the key it is handed over under ("answers:4.2", "changes:4.2",
 *   "wave"), what became of its last hand-over; and per question whose answer the
 *   inbox keeps ("answer:4.2/1"), the hand-over that carried it
 * @property {(handOverKey: string, items: import("../../lib/inbox.mjs").GivenItem[], texts: { noteWhenKept: string, textToPaste: string }, whenKept: (outcome: import("./sendToInbox.mjs").HandOverOutcome) => void) => Promise<void>} handOver
 *   sends a move to the inbox, or shows the text to paste in the conversation when no
 *   server takes it; `whenKept` is called once the inbox holds the items, with what
 *   became of the hand-over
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
 * @property {string | null} leafOfQuestionsShown the id of the leaf whose questions the
 *   dialog of questions shows over the Follow view; null while it is closed
 * @property {string | null} questionShown the id of the question that view shows whole;
 *   null, or a question that is not among those to answer, shows the leaf's first one
 * @property {(leafId: string | null) => void} showQuestionsOfLeaf opens the dialog on
 *   the questions of a leaf, which it picks in the tree; null closes it
 * @property {(questionId: string) => void} showQuestion shows another question of the
 *   leaf the dialog of questions is open on
 * @property {(leafId: string, file: string) => string | null} buildAddressOfQuestionImage
 *   the address the server gives an image at, registered for the questions of a leaf
 *   under that file name; null in a page written as a file, which no server gives
 *   images to
 * @property {(leafId: string) => void} showLeafInPlan opens the Plan view on a leaf of
 *   the plan this page was drawn from
 * @property {string[]} leafIdsOfPagePlan the leaves of the plan this page was drawn
 *   from: the state followed may hold others, added to the plan since
 * @property {(eventName: string, data: any) => void} receiveEvent takes an event of the
 *   server's stream
 * @property {() => void} showCut the stream was cut; the page listens again
 * @property {() => void} showRefusal the server no longer knows the page's token: it
 *   was started again, and this page cannot listen to it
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
 * @param {(leafId: string) => void} showLeafInPlan opens the Plan view on a leaf of the
 *   page's plan
 * @returns {FollowView}
 */
export function showFollowView(pageData, language, translate, showLeafInPlan) {
  const { follow } = pageData
  // The page's title without the count of what waits for the developer.
  const pageTitle = document.title
  const filtersKey = `pr-tree.followFilters.${pageData.story.key}`
  const followView = getElement("follow-view")
  /** @returns {Element[]} what the keyboard can reach in the view */
  const listControlsOfView = () => [
    ...followView.querySelectorAll("button, a, input, textarea"),
  ]
  const inboxHandOver = createInboxHandOver(pageData, translate)
  const agentsAtATimeField = createAgentsAtATimeField(pageData, translate)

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
    agentsAtATimeField.draw(state)
    const queueCount = state?.developerQueue.length
    document.title = queueCount ? `(${queueCount}) ${pageTitle}` : pageTitle
  }

  function draw() {
    drawFrame()
    // What the keyboard is on is drawn again: the keyboard stays on it, and the caret
    // where it was in a field being typed in. A control that carries a key is found by
    // it, whatever was added above it; another by its place among the controls.
    const focused = /** @type {HTMLTextAreaElement} */ (document.activeElement)
    const focusKey = focused.getAttribute("data-focus-key")
    const focusedPosition = listControlsOfView().indexOf(focused)
    const caret = focused.matches("textarea")
      ? /** @type {const} */ ([focused.selectionStart, focused.selectionEnd])
      : null
    drawQueue(view)
    drawFollowTree(view)
    drawNodePanel(view)
    drawQuestionsView(view)
    const controlDrawnAgain = /** @type {HTMLTextAreaElement | undefined} */ (
      focusKey === null
        ? listControlsOfView()[focusedPosition]
        : [...followView.querySelectorAll("[data-focus-key]")].find(
            (control) => control.getAttribute("data-focus-key") === focusKey,
          )
    )
    controlDrawnAgain?.focus()
    if (caret && controlDrawnAgain?.matches("textarea"))
      controlDrawnAgain.setSelectionRange(...caret)
  }

  /** @type {FollowView} */
  const view = {
    translate,
    story: pageData.story.key,
    isGivenByServer: inboxHandOver.isGivenByServer,
    answerDrafts: {},
    changesDrafts: {},
    wavePick: null,
    handOverOutcomes: {},
    async handOver(handOverKey, items, texts, whenKept) {
      const outcome = await inboxHandOver.handOver(items, texts)
      if (!outcome) return
      if (outcome.keptAt !== null) whenKept(outcome)
      view.handOverOutcomes[handOverKey] = outcome
      draw()
      const { textToPaste } = outcome
      // The developer may have picked another node meanwhile: its field is not drawn.
      const fieldOfText = [
        ...followView.querySelectorAll("textarea[data-text-of-hand-over]"),
      ].find(
        (field) => field.getAttribute("data-text-of-hand-over") === handOverKey,
      )
      if (textToPaste !== null && fieldOfText)
        await selectAndCopy(
          /** @type {HTMLTextAreaElement} */ (fieldOfText),
          textToPaste,
        )
    },
    words: {
      translate,
      formatTime: (isoTime) => formatTimeForReader(isoTime, language),
      formatNumber: (value) => value.toLocaleString(language),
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
    showLeafInPlan,
    buildAddressOfQuestionImage: (leafId, file) =>
      follow.token === null
        ? null
        : `/api/plans/${pageData.story.key}/captures/${leafId}/questions/${encodeURIComponent(file)}?t=${encodeURIComponent(follow.token)}`,
    leafIdsOfPagePlan: pageData.leaves.map((leaf) => leaf.id),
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
    leafOfQuestionsShown: null,
    questionShown: null,
    showQuestionsOfLeaf(leafId) {
      view.leafOfQuestionsShown = leafId
      view.questionShown = null
      if (leafId !== null) view.pickedNode = { kind: "leaf", id: leafId }
      draw()
      // The keyboard follows the developer: into the view opened, then back on what
      // opened it.
      const reachedByKeyboard = /** @type {HTMLElement | null} */ (
        followView.querySelector(
          leafId === null
            ? "#follow-panel [data-answer-questions]"
            : "#questions-title",
        )
      )
      reachedByKeyboard?.focus()
    },
    showQuestion(questionId) {
      view.questionShown = questionId
      draw()
    },
    receiveEvent(eventName, data) {
      view.connection = "live"
      // A heartbeat changes nothing of what is drawn but the pill.
      if (eventName === "heartbeat") return drawFrame()
      if (eventName === "state") {
        view.state = data
        view.problem = null
        // A state that holds what the inbox kept says itself what became of it.
        view.handOverOutcomes = Object.fromEntries(
          Object.entries(view.handOverOutcomes).filter(
            ([, outcome]) => !isKeptInState(outcome, data),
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
  // A click on the veil, outside the dialog of questions, closes it.
  const questionsVeil = getElement("questions-veil")
  questionsVeil.addEventListener("click", (event) => {
    if (event.target === questionsVeil) view.showQuestionsOfLeaf(null)
  })
  draw()
  return view
}
