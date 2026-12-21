// @ts-check
// The two dialogs of the page, over a veil: the whole brief of a leaf, and the approval
// of the plan with the authorization the developer agrees to. The keyboard is also kept
// here inside any other dialog a view shows over its own veil.
import { getElement } from "./dom.mjs"

const DIALOG_IDS = ["brief-dialog", "approval-dialog"]

/** @returns {boolean} whether a dialog is shown */
export const isDialogOpen = () => !getElement("dialog-veil").hidden

/**
 * What the keyboard was on when the dialog shown opened: it goes back there when the
 * dialog closes.
 * @type {HTMLElement | null}
 */
let focusedBeforeDialog = null

/** Closes the dialog shown. */
export function closeDialogs() {
  getElement("dialog-veil").hidden = true
  for (const dialogId of DIALOG_IDS) getElement(dialogId).hidden = true
  ;/** @type {HTMLElement} */ (focusedBeforeDialog).focus()
  focusedBeforeDialog = null
}

/**
 * @param {string} dialogId
 * @param {string} idOfElementToFocus where the keyboard goes when the dialog opens
 */
function openDialog(dialogId, idOfElementToFocus) {
  // A dialog opens from the page, never from another dialog: the veil covers the page.
  focusedBeforeDialog = /** @type {HTMLElement} */ (document.activeElement)
  getElement("dialog-veil").hidden = false
  getElement(dialogId).hidden = false
  getElement(idOfElementToFocus).focus()
}

/**
 * @param {string} title
 * @param {string} briefText
 */
export function openBriefDialog(title, briefText) {
  getElement("brief-title").textContent = title
  getElement("brief-text").textContent = briefText
  openDialog("brief-dialog", "brief-text")
}

export function openApprovalDialog() {
  const agreed = /** @type {HTMLInputElement} */ (getElement("approval-agreed"))
  agreed.checked = false
  getElement("approval-confirm").toggleAttribute("disabled", true)
  openDialog("approval-dialog", "approval-agreed")
}

/**
 * Wires the dialogs, once.
 * @param {() => void} onApprovalConfirmed called when the developer ticked the
 *   authorization and asks for their approval text
 */
export function wireDialogs(onApprovalConfirmed) {
  const agreed = /** @type {HTMLInputElement} */ (getElement("approval-agreed"))
  agreed.addEventListener("change", () =>
    getElement("approval-confirm").toggleAttribute("disabled", !agreed.checked),
  )
  getElement("approval-confirm").addEventListener("click", () => {
    closeDialogs()
    onApprovalConfirmed()
  })
  getElement("approval-cancel").addEventListener("click", closeDialogs)
  getElement("brief-close").addEventListener("click", closeDialogs)
  // Tab stays in the dialog shown, whichever view shows it: past its last control it
  // comes back to the first, and the other way round, so that the keyboard never reaches
  // the page behind the veil.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return
    const dialogShown = [
      .../** @type {NodeListOf<HTMLElement>} */ (
        document.querySelectorAll('[role="dialog"]')
      ),
    ].find((dialog) => !dialog.hidden)
    if (!dialogShown) return
    const controls = /** @type {HTMLElement[]} */ ([
      ...dialogShown.querySelectorAll(
        'button:not([disabled]), input, textarea, summary, [tabindex]:not([tabindex="-1"])',
      ),
    ])
    const position = controls.indexOf(
      /** @type {HTMLElement} */ (document.activeElement),
    )
    const lastPosition = controls.length - 1
    const isLeaving = event.shiftKey
      ? position <= 0
      : position === -1 || position === lastPosition
    if (!isLeaving) return
    event.preventDefault()
    controls[event.shiftKey ? lastPosition : 0].focus()
  })
  // A click on the veil, outside the dialog, closes it.
  const veil = getElement("dialog-veil")
  veil.addEventListener("click", (event) => {
    if (event.target === veil) closeDialogs()
  })
}
