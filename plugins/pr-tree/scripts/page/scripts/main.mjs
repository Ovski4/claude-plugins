// @ts-check
// Starts the page: reads what was written in it, picks the language, and draws its two
// views. It is the last script pasted into the page.
import { buildTranslate, PAGE_LANGUAGES } from "../pageTexts.mjs"
import { readKept } from "./browserMemory.mjs"
import { closeDialogs, isDialogOpen } from "./dialogs.mjs"
import { getElement, writeNamedTexts } from "./dom.mjs"
import { showFollowView } from "./followView.mjs"
import {
  isPageSettingsOpen,
  LANGUAGE_STORAGE_KEY,
  showHeader,
  showPageSettings,
} from "./header.mjs"
import { listenToStoryEvents } from "./liveState.mjs"
import { showPlanView } from "./planView.mjs"
import { isFollowViewShown, showViewTabs } from "./viewTabs.mjs"

/**
 * The language the page is read in: the one the developer picked in the settings, else
 * the repo's, written on the page's <html>.
 * @returns {import("../pageTexts.mjs").PageLanguage}
 */
function pickLanguage() {
  const keptLanguage = readKept(LANGUAGE_STORAGE_KEY)
  return /** @type {import("../pageTexts.mjs").PageLanguage} */ (
    keptLanguage !== null && Object.hasOwn(PAGE_LANGUAGES, keptLanguage)
      ? keptLanguage
      : document.documentElement.lang
  )
}

export function startPage() {
  /** @type {import("../../lib/planPage.mjs").PageData} */
  const pageData = JSON.parse(
    /** @type {string} */ (getElement("page-data").textContent),
  )
  const language = pickLanguage()
  document.documentElement.lang = language
  const translate = buildTranslate(language)
  writeNamedTexts(translate)
  showHeader(pageData, language, translate)
  const planView = showPlanView(pageData, translate)
  const followView = showFollowView(pageData, language, translate, (leafId) => {
    getElement("tab-plan").click()
    planView.showLeaf(leafId)
  })
  // One plans before one follows: the page opens on the plan until it is approved.
  showViewTabs(pageData.approval.state === "approved" ? "follow" : "plan")

  // Escape closes what is open, innermost first: a dialog, then the page's settings,
  // then the field the caret is in, then the dialog of the questions of a leaf, then
  // what is picked in the view shown.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return
    const focused = /** @type {HTMLElement | null} */ (document.activeElement)
    if (isDialogOpen()) closeDialogs()
    else if (isPageSettingsOpen()) showPageSettings(false)
    else if (focused?.matches("input, textarea, select")) focused.blur()
    else if (!isFollowViewShown()) planView.pickLeaf(null)
    else if (followView.leafOfQuestionsShown !== null)
      followView.showQuestionsOfLeaf(null)
    else followView.pickNode(null)
  })

  const { token } = pageData.follow
  if (token !== null)
    listenToStoryEvents({
      story: pageData.story.key,
      token,
      onEvent(eventName, data) {
        followView.receiveEvent(eventName, data)
        if (eventName === "state") planView.receiveState(data)
      },
      onCut: followView.showCut,
      onRefusal: followView.showRefusal,
    })
}
