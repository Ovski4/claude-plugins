// @ts-check
// The Plan view: what the developer picked, ticked and asked to change, and the drawing
// of each part of the screen from it. What they ticked and their corrections are kept by
// the browser from one visit to the next.
import { drawBar, offerTextToPaste, wireBar } from "./bar.mjs"
import { drawBreakdown } from "./breakdown.mjs"
import { keep, readKeptList } from "./browserMemory.mjs"
import { listLeafChecks } from "./compose.mjs"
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
    drawBreakdown(view)
    drawBar(view)
    if (whileTyping) return
    drawLeafPanel(view)
    drawPlanFacts(view)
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
      const nextCheck = view.leafChecks.find(
        (check) =>
          check.whyNotYet === null && !view.tickedHashes.includes(check.hash),
      )
      // The button is hidden when nothing is left to tick.
      if (!nextCheck) return
      // Whatever was picked is dropped first: the box is not shown beside another leaf.
      view.pickedLeafId = null
      view.pointedLeafId = nextCheck.leafId
      draw()
      document
        .querySelector(`tr[data-leaf="${nextCheck.leafId}"]`)
        ?.scrollIntoView({ block: "center" })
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
  // Escape closes what is open, innermost first: a dialog, then the field the caret is
  // in, then the picked leaf.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return
    const focused = /** @type {HTMLElement | null} */ (document.activeElement)
    if (isDialogOpen()) closeDialogs()
    else if (focused?.matches("input, textarea, select")) focused.blur()
    else view.pickLeaf(null)
  })
  draw()
  return view
}
