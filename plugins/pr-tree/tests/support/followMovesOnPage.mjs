// @ts-check
// What the tests of the developer's moves do and read in the Follow view of a page
// opened without a browser (pageDom.mjs).

/**
 * Picks a leaf in the tree of the Follow view, as a click on its name does.
 * @param {import("./pageDom.mjs").OpenedPage} page
 * @param {string} leafId
 */
export const pickLeaf = (page, leafId) =>
  page.find(`tr[data-followed-leaf="${leafId}"] .node-pick`).click()

/**
 * @param {import("./pageDom.mjs").OpenedPage} page
 * @param {string} handOverKey the key the move is handed over under: "changes:3"
 * @returns what ends the move: its button, and what the page says of its last hand-over
 */
export const readHandOver = (page, handOverKey) => {
  const button = /** @type {HTMLButtonElement} */ (
    page.find(`[data-hand-over="${handOverKey}"]`)
  )
  const parent = /** @type {HTMLElement} */ (button.parentElement)
  return {
    button: button.textContent,
    isDisabled: button.disabled,
    note: parent.querySelector(".hand-over-note")?.textContent ?? null,
    textToPaste:
      /** @type {HTMLTextAreaElement | null} */ (
        parent.querySelector("[data-text-of-hand-over]")
      )?.value ?? null,
  }
}
