// @ts-check
// The Plan view: what the developer picked, ticked and asked to change, and the drawing
// of each part of the screen from it. What they ticked and their corrections are kept by
// the browser from one visit to the next.
import { drawBar, offerTextToPaste, wireBar } from "./bar.mjs"
import { drawBreakdown } from "./breakdown.mjs"
import { keep, readKeptList } from "./browserMemory.mjs"
import { listChecksLeftToTick, listLeafChecks } from "./compose.mjs"
import {
  buildApprovalText,
  removeCorrection,
  setCorrection,
} from "./corrections.mjs"
import {
  closeDialogs,
  isDialogOpen,
  openApprovalDialog,
  openBriefDialog,
  wireDialogs,
} from "./dialogs.mjs"
import { getElement } from "./dom.mjs"
import { isPageSettingsOpen, showPageSettings } from "./header.mjs"
import { drawLeafPanel } from "./leafPanel.mjs"
import { drawPlanFacts } from "./planFacts.mjs"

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
 * @property {(leafId: string | null) => void} pickLeaf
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

/**
 * @param {import("../../lib/planPageData.mjs").PlanPageData} pageData
 * @param {import("../pageTexts.mjs").Translate} translate
 */
export function showPlanView(pageData, translate) {
  const tickedKey = `pr-tree.checked.${pageData.story.key}`
  // The corrections are about one version of the plan: a page drawn from another
  // version starts without them.
  const correctionsKey = `pr-tree.corrections.${pageData.story.key}.${pageData.planHash}`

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
    // The text shown was built from the earlier corrections.
    view.textToPaste = null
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
    pickLeaf(leafId) {
      view.pickedLeafId = leafId
      view.pointedLeafId = null
      draw()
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
      const rowOfLeaf = /** @type {Element} */ (
        [...document.querySelectorAll("tr[data-leaf]")].find(
          (row) => row.getAttribute("data-leaf") === nextCheck.leafId,
        )
      )
      rowOfLeaf.scrollIntoView({ block: "center" })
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

  getElement("banner").hidden =
    pageData.approval.state !== "changed-since-approval"
  wireBar(view)
  wireDialogs(() =>
    offerTextToPaste(
      view,
      buildApprovalText(pageData, translate("approve.sentence")),
    ),
  )
  // Escape closes what is open, innermost first: a dialog, then the page's settings,
  // then the field the caret is in, then the picked leaf.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return
    const focused = /** @type {HTMLElement | null} */ (document.activeElement)
    if (isDialogOpen()) closeDialogs()
    else if (isPageSettingsOpen()) showPageSettings(false)
    else if (focused?.matches("input, textarea, select")) focused.blur()
    else view.pickLeaf(null)
  })
  draw()
  return view
}
