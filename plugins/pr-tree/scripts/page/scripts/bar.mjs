// @ts-check
// The bar at the bottom of the window: how far the developer is in reading the leaves,
// the corrections that wait to be handed over to the orchestrator, and the approval.
import {
  findWhyApprovalIsNotOffered,
  isApprovalWaitingForOrchestrator,
  listChecksLeftToTick,
} from "./compose.mjs"
import { findCorrectionSubject, findPickedOptionText } from "./corrections.mjs"
import { createElement, getElement } from "./dom.mjs"

/** @typedef {import("./planView.mjs").PlanView} PlanView */

/**
 * @param {PlanView} view
 * @param {import("./corrections.mjs").Correction} correction
 * @returns {string} the correction as the bar lists it, in the page's language
 */
function describeCorrection({ pageData, translate }, correction) {
  if (correction.type === "plan-correction")
    return correction.leaf === null
      ? translate("correction.plan", { words: correction.words })
      : translate("correction.leaf", {
          leaf: correction.leaf,
          words: correction.words,
        })
  if (correction.type === "plan-setting")
    return translate("correction.setting", {
      setting: translate(`planSettings.${correction.setting}`),
      value: correction.value,
    })
  return translate("correction.answer", {
    question: correction.question,
    option: findPickedOptionText(pageData.questions, correction),
  })
}

/** @param {PlanView} view */
export function drawBar(view) {
  const { pageData, translate, corrections } = view
  const checksLeftToTick = listChecksLeftToTick(
    view.leafChecks,
    view.tickedHashes,
  )
  const checksThatCanBeTicked = view.leafChecks.filter(
    (check) => check.whyNotYet === null,
  )
  // Counted over the boxes that can be ticked: "8 / 8" says everything readable was read.
  const waitingCount = pageData.leaves.length - checksThatCanBeTicked.length
  getElement("review-count").textContent = translate(
    waitingCount ? "review.countWithWaiting" : "review.count",
    {
      reviewedCount: checksThatCanBeTicked.length - checksLeftToTick.length,
      totalCount: checksThatCanBeTicked.length,
      waitingCount,
    },
  )
  getElement("review-next").hidden = checksLeftToTick.length === 0

  getElement("feedback-count").textContent = corrections.length
    ? translate(
        view.isGivenByServer ? "corrections.toSend" : "corrections.count",
        { count: corrections.length },
      )
    : translate("corrections.none")
  getElement("feedback-hand-over").hidden = corrections.length === 0
  getElement("feedback-hand-over").textContent = translate(
    view.isGivenByServer ? "corrections.send" : "corrections.copy",
  )
  getElement("feedback-reset").hidden = corrections.length === 0
  getElement("feedback-lines").replaceChildren(
    ...corrections.map((correction) => {
      const remove = createElement("button", {
        type: "button",
        text: "×",
        "aria-label": translate("corrections.remove"),
      })
      remove.addEventListener("click", () =>
        view.removeCorrection(findCorrectionSubject(correction)),
      )
      return createElement("li", {}, [
        createElement("span", { text: describeCorrection(view, correction) }),
        remove,
      ])
    }),
  )

  const handOverNote = getElement("hand-over-note")
  handOverNote.hidden = view.handOverNote === null
  handOverNote.textContent = view.handOverNote ?? ""

  const whyNoApproval = findWhyApprovalIsNotOffered(
    pageData,
    corrections,
    view.hasSentApproval ||
      isApprovalWaitingForOrchestrator(view.followedState),
  )
  const approvalStatus = getElement("approval-status")
  approvalStatus.hidden = whyNoApproval === null
  approvalStatus.textContent =
    whyNoApproval === null
      ? ""
      : whyNoApproval === "done"
        ? translate("approve.done")
        : translate(`approve.notOffered.${whyNoApproval}`)
  getElement("approve-button").hidden = whyNoApproval !== null

  const textToPaste = /** @type {HTMLTextAreaElement} */ (
    getElement("feedback-text")
  )
  textToPaste.hidden = view.textToPaste === null
  textToPaste.value = view.textToPaste ?? ""
}

/**
 * Shows a text for the developer to paste in the conversation, selected, and copies it
 * when the browser lets a page do so.
 * @param {PlanView} view
 * @param {string} text
 * @param {HTMLElement} [buttonToMark] the button that says "Copié" once the text is copied
 */
export async function offerTextToPaste(view, text, buttonToMark) {
  view.showTextToPaste(text)
  const textToPaste = /** @type {HTMLTextAreaElement} */ (
    getElement("feedback-text")
  )
  textToPaste.select()
  try {
    await navigator.clipboard.writeText(text)
    if (buttonToMark)
      buttonToMark.textContent = view.translate("corrections.copied")
  } catch {
    // The browser keeps the clipboard from a page opened from a file: the text stays
    // selected in its field, for the developer to copy.
  }
}

/**
 * Wires the buttons of the bar, once, and keeps the page's end above the bar whatever
 * its height.
 * @param {PlanView} view
 */
export function wireBar(view) {
  getElement("review-next").addEventListener("click", () =>
    view.pointNextCheck(),
  )
  getElement("feedback-hand-over").addEventListener("click", () =>
    view.handOverCorrections(),
  )
  getElement("feedback-reset").addEventListener("click", () =>
    view.clearCorrections(),
  )
  getElement("approve-button").addEventListener("click", () =>
    view.openApproval(),
  )
  const bar = getElement("feedback")
  new ResizeObserver(() =>
    document.documentElement.style.setProperty(
      "--corrections-bar-height",
      `${bar.offsetHeight}px`,
    ),
  ).observe(bar)
}
