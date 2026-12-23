// @ts-check
// The two views of the page, Plan then Follow, and the tabs that show one or the other.
// The view shown is in the address, after "#", so that a link opens the page on it.
import { getElement } from "./dom.mjs"

const VIEW_NAMES = /** @type {const} */ (["plan", "follow"])
/** @typedef {typeof VIEW_NAMES[number]} ViewName */

/** @returns {ViewName | undefined} the view the address names, if it names one */
const readViewOfAddress = () =>
  VIEW_NAMES.find((viewName) => location.hash === `#${viewName}`)

/** @returns {boolean} whether the Follow view is the one shown */
export const isFollowViewShown = () => !getElement("follow-view").hidden

/**
 * @param {ViewName} viewOpenedFirst the view shown when the address names none: Plan
 *   while the plan is a draft, Follow once it is approved
 */
export function showViewTabs(viewOpenedFirst) {
  /** @param {ViewName} viewShown */
  function showView(viewShown) {
    for (const viewName of VIEW_NAMES) {
      getElement(`${viewName}-view`).hidden = viewName !== viewShown
      const tab = getElement(`tab-${viewName}`)
      tab.setAttribute("aria-selected", String(viewName === viewShown))
      // Tab reaches the selected tab only; the arrows go from one tab to the other.
      tab.tabIndex = viewName === viewShown ? 0 : -1
    }
  }
  for (const viewName of VIEW_NAMES) {
    const tab = getElement(`tab-${viewName}`)
    const otherTab = getElement(
      `tab-${viewName === "plan" ? "follow" : "plan"}`,
    )
    tab.addEventListener("click", () => {
      location.hash = `#${viewName}`
      showView(viewName)
    })
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
      otherTab.focus()
      otherTab.click()
    })
  }
  // The browser's "back" changes the address without loading the page again.
  window.addEventListener("hashchange", () =>
    showView(readViewOfAddress() ?? viewOpenedFirst),
  )
  showView(readViewOfAddress() ?? viewOpenedFirst)
}
