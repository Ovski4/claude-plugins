// @ts-check
// The Plan view: what the developer picked, ticked and asked to change, and the drawing
// of each part of the screen from it. What they ticked and their corrections are kept by
// the browser from one visit to the next. Their corrections and their approval are handed
// over to the orchestrator: sent to the inbox by a page a server gives, shown as a text to
// paste in the conversation by a page written as a file.
import { drawBar, offerTextToPaste, wireBar } from "./bar.mjs"
import { drawBreakdown } from "./breakdown.mjs"
import { keep, readKeptList } from "./browserMemory.mjs"
import {
  isPlanOfPageOutdated,
  listChecksLeftToTick,
  listLeafChecks,
} from "./compose.mjs"
import {
  buildApprovalText,
  buildChangeApprovalText,
  buildCorrectionsText,
  buildInboxItemOfCorrection,
  removeCorrection,
  setCorrection,
} from "./corrections.mjs"
import { openApprovalDialog, openBriefDialog, wireDialogs } from "./dialogs.mjs"
import { getElement } from "./dom.mjs"
import { drawLeafPanel } from "./leafPanel.mjs"
import { drawPlanChange } from "./planChangeList.mjs"
import { drawPlanFacts } from "./planFacts.mjs"
import { createInboxHandOver, isKeptInState } from "./sendToInbox.mjs"

// The texts of the approval, per element of the page: of a whole plan, which carries
// the developer's authorization, and of the change of a plan approved before.
const TEXT_KEYS_TO_APPROVE_A_PLAN = {
  "approve-button": "approve.button",
  "approval-title": "approve.dialog.title",
  "approval-sentence": "approve.sentence",
  "approval-hint-of-server": "approve.sends",
}
const TEXT_KEYS_TO_APPROVE_A_CHANGE = {
  "approve-button": "approve.change.button",
  "approval-title": "approve.change.dialog.title",
  "approval-sentence": "approve.change.sentence",
  "approval-hint-of-server": "approve.change.sends",
}

/**
 * @typedef {object} PlanView
 * @property {import("../../lib/planPageData.mjs").PlanPageData} pageData
 * @property {import("../pageTexts.mjs").Translate} translate
 * @property {string | null} pickedLeafId the leaf the panel shows
 * @property {string | null} pointedLeafId the leaf whose box « Suivante à vérifier » has
 *   just brought into view
 * @property {import("./corrections.mjs").Correction[]} corrections
 * @property {string[]} tickedHashes what the developer read of each leaf they ticked
 * @property {import("./compose.mjs").LeafCheck[]} leafChecks the box of each leaf, as
 *   the corrections leave it
 * @property {string | null} textToPaste the text shown in the bar for the conversation
 * @property {(text: string) => void} showTextToPaste
 * @property {boolean} isGivenByServer whether a server gave the page, and takes what
 *   the developer hands over; false for a page written as a file
 * @property {string | null} handOverNote what the bar says of the last hand-over: what
 *   was sent, or why it was not
 * @property {{ what: "corrections" | "approval", keptAt: string } | null} keptSinceState
 *   what this page handed over last and the inbox kept, while no state holds it yet
 * @property {import("../../lib/computeState.mjs").State | null} followedState the state
 *   of the plan as last known; null when the page holds none
 * @property {(state: import("../../lib/computeState.mjs").State) => void} receiveState
 *   takes a state the server sent
 * @property {() => Promise<void>} handOverCorrections
 * @property {(leafId: string | null) => void} pickLeaf
 * @property {(leafId: string) => void} showLeaf picks a leaf of the plan and brings its
 *   row of the breakdown into view
 * @property {(hash: string, isTicked: boolean) => void} tickLeaf
 * @property {() => void} pointNextCheck
 * @property {(correction: import("./corrections.mjs").Correction, options?: { whileTyping?: boolean }) => void} setCorrection
 * @property {(subject: string, options?: { whileTyping?: boolean }) => void} removeCorrection
 *   `whileTyping`: the change comes from a field being typed in, which is left as it is
 * @property {() => void} clearCorrections
 * @property {(leaf: import("../../lib/planPageData.mjs").PageLeaf) => void} showBrief
 * @property {() => void} openApproval
 */

// The parts of the screen drawn again when what the developer picked, ticked or asked
// to change changes.
const PART_IDS = ["breakdown", "leaf-panel", "plan-facts"]

/**
 * @param {HTMLElement} part
 * @returns {HTMLElement[]} what the keyboard can reach in a part of the screen
 */
const listControls = (part) =>
  /** @type {HTMLElement[]} */ ([
    ...part.querySelectorAll("button, input, select, textarea"),
  ])

/**
 * @returns {{ element: Element, part: HTMLElement, position: number } | null} the control
 *   the keyboard is on, with its place among the controls of its part of the screen;
 *   null when the keyboard is elsewhere
 */
function findFocusedControl() {
  const element = document.activeElement
  const part = PART_IDS.map(getElement).find((each) => each.contains(element))
  return element && part
    ? {
        element,
        part,
        position: listControls(part).indexOf(
          /** @type {HTMLElement} */ (element),
        ),
      }
    : null
}

/** @param {string} leafId a leaf the breakdown has a row for */
function bringRowOfLeafIntoView(leafId) {
  const rowOfLeaf = /** @type {Element} */ (
    [...document.querySelectorAll("tr[data-leaf]")].find(
      (row) => row.getAttribute("data-leaf") === leafId,
    )
  )
  rowOfLeaf.scrollIntoView({ block: "center" })
}

/**
 * @param {import("../../lib/planPage.mjs").PageData} pageData
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {PlanView}
 */
export function showPlanView(pageData, translate) {
  const tickedKey = `pr-tree.checked.${pageData.story.key}`
  // The corrections are about one version of the plan: a page drawn from another
  // version starts without them.
  const correctionsKey = `pr-tree.corrections.${pageData.story.key}.${pageData.planHash}`

  const inboxHandOver = createInboxHandOver(pageData, translate)

  /**
   * Hands items over, then says in the bar what became of them.
   * @param {"corrections" | "approval"} what
   * @param {import("../../lib/inbox.mjs").GivenItem[]} items
   * @param {{ noteWhenKept: string, textToPaste: string }} texts
   * @param {() => void} whenKept
   */
  async function handOver(what, items, texts, whenKept) {
    const outcome = await inboxHandOver.handOver(items, texts)
    if (!outcome) return
    if (outcome.keptAt !== null) {
      whenKept()
      view.keptSinceState = { what, keptAt: outcome.keptAt }
    }
    // Set once the corrections changed: a change of them takes the note away.
    view.handOverNote = outcome.note
    if (outcome.textToPaste === null) return drawBar(view)
    // A page written as a file says on its button that the text is copied.
    return offerTextToPaste(
      view,
      outcome.textToPaste,
      what === "corrections" && !inboxHandOver.isGivenByServer
        ? getElement("feedback-hand-over")
        : undefined,
    )
  }

  /** @param {{ whileTyping?: boolean }} [options] */
  function draw({ whileTyping = false } = {}) {
    view.leafChecks = listLeafChecks(pageData, view.corrections)
    const focusedControl = findFocusedControl()
    drawBreakdown(view)
    drawBar(view)
    if (!whileTyping) {
      drawLeafPanel(view)
      drawPlanFacts(view)
    }
    // The control the developer just used was drawn again: the keyboard stays on it.
    if (focusedControl && !focusedControl.element.isConnected)
      listControls(focusedControl.part)[focusedControl.position]?.focus()
  }

  /**
   * @param {import("./corrections.mjs").Correction[]} corrections
   * @param {{ whileTyping?: boolean }} [options]
   */
  function changeCorrections(corrections, options) {
    view.corrections = corrections
    // The text shown, and what was said of the last hand-over, were about the earlier
    // corrections.
    view.textToPaste = null
    view.handOverNote = null
    keep(correctionsKey, JSON.stringify(corrections))
    draw(options)
  }

  /** @type {PlanView} */
  const view = {
    pageData,
    translate,
    pickedLeafId: null,
    pointedLeafId: null,
    corrections: readKeptList(correctionsKey),
    tickedHashes: readKeptList(tickedKey),
    leafChecks: [],
    textToPaste: null,
    showTextToPaste(text) {
      view.textToPaste = text
      drawBar(view)
    },
    isGivenByServer: inboxHandOver.isGivenByServer,
    handOverNote: null,
    keptSinceState: null,
    followedState: pageData.follow.state,
    receiveState(state) {
      view.followedState = state
      if (view.keptSinceState && isKeptInState(view.keptSinceState, state))
        view.keptSinceState = null
      getElement("plan-outdated").hidden = !isPlanOfPageOutdated(
        pageData,
        state,
      )
      drawBar(view)
    },
    async handOverCorrections() {
      const sentCorrections = view.corrections.map((correction) =>
        JSON.stringify(correction),
      )
      await handOver(
        "corrections",
        view.corrections.map(buildInboxItemOfCorrection),
        {
          noteWhenKept: translate("corrections.sent", {
            count: sentCorrections.length,
          }),
          textToPaste: buildCorrectionsText(pageData, view.corrections),
        },
        // What the developer wrote while the server answered was not sent: it stays.
        () =>
          changeCorrections(
            view.corrections.filter(
              (correction) =>
                !sentCorrections.includes(JSON.stringify(correction)),
            ),
          ),
      )
    },
    pickLeaf(leafId) {
      view.pickedLeafId = leafId
      view.pointedLeafId = null
      draw()
    },
    showLeaf(leafId) {
      view.pickLeaf(leafId)
      bringRowOfLeafIntoView(leafId)
    },
    tickLeaf(hash, isTicked) {
      view.tickedHashes = [
        ...view.tickedHashes.filter((tickedHash) => tickedHash !== hash),
        ...(isTicked ? [hash] : []),
      ]
      view.pointedLeafId = null
      keep(tickedKey, JSON.stringify(view.tickedHashes))
      draw()
    },
    pointNextCheck() {
      const [nextCheck] = listChecksLeftToTick(
        view.leafChecks,
        view.tickedHashes,
      )
      // The button is hidden when nothing is left to tick.
      if (!nextCheck) return
      // Whatever was picked is dropped first: the box is not shown beside another leaf.
      view.pickedLeafId = null
      view.pointedLeafId = nextCheck.leafId
      draw()
      bringRowOfLeafIntoView(nextCheck.leafId)
    },
    setCorrection: (correction, options) =>
      changeCorrections(setCorrection(view.corrections, correction), options),
    removeCorrection: (subject, options) =>
      changeCorrections(removeCorrection(view.corrections, subject), options),
    clearCorrections: () => changeCorrections([]),
    showBrief: (leaf) =>
      openBriefDialog(
        `${translate("panel.brief")} — ${leaf.id} · ${leaf.title}`,
        leaf.brief || translate("panel.brief.notWritten"),
      ),
    openApproval: openApprovalDialog,
  }

  // A plan approved before: the developer approves what changed, and the authorization
  // they gave stays, so the page asks for none.
  const approvesChangeOnly =
    pageData.approval.state === "changed-since-approval"
  getElement("banner").hidden = !approvesChangeOnly
  drawPlanChange(pageData, translate)
  const approvalTextKeys = approvesChangeOnly
    ? TEXT_KEYS_TO_APPROVE_A_CHANGE
    : TEXT_KEYS_TO_APPROVE_A_PLAN
  if (approvesChangeOnly)
    for (const elementId of [
      "approve-button",
      "approval-title",
      "approval-sentence",
    ])
      getElement(elementId).textContent = translate(
        approvalTextKeys[
          /** @type {keyof typeof approvalTextKeys} */ (elementId)
        ],
      )
  wireBar(view)
  getElement("plan-reload").addEventListener("click", () => location.reload())
  if (inboxHandOver.isGivenByServer) {
    getElement("approval-confirm").textContent = translate("approve.send")
    getElement("approval-hint").textContent = translate(
      approvalTextKeys["approval-hint-of-server"],
    )
  }
  wireDialogs(() => {
    const sentenceAgreedTo = translate(approvalTextKeys["approval-sentence"])
    return handOver(
      "approval",
      [
        {
          type: "plan-approved",
          ...(!approvesChangeOnly && { authorization: sentenceAgreedTo }),
          planHash: pageData.planHash,
        },
      ],
      {
        noteWhenKept: translate("approve.sent"),
        textToPaste: approvesChangeOnly
          ? buildChangeApprovalText(pageData, sentenceAgreedTo)
          : buildApprovalText(pageData, sentenceAgreedTo),
      },
      // What the state says of the approval is enough: nothing else to forget.
      () => {},
    )
  })
  draw()
  return view
}
