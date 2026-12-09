// @ts-check
// The header of the page: the story, the approval pill, what the plan is built on, and
// the settings panel with the language.
import { PAGE_LANGUAGES } from "../pageTexts.mjs"
import { keep } from "./browserMemory.mjs"
import { getElement } from "./dom.mjs"

/** The name the browser keeps the developer's language under, for every pr-tree page. */
export const LANGUAGE_STORAGE_KEY = "pr-tree.language"

/** @returns {boolean} whether the settings panel of the page is shown */
export const isPageSettingsOpen = () => !getElement("page-settings").hidden

/** @param {boolean} isShown */
export function showPageSettings(isShown) {
  getElement("page-settings").hidden = !isShown
  getElement("settings-button").setAttribute("aria-expanded", String(isShown))
}

/**
 * @param {import("../../lib/planPageData.mjs").PlanPageData} pageData
 * @param {import("../pageTexts.mjs").PageLanguage} language the one the page is read in
 * @param {import("../pageTexts.mjs").Translate} translate
 */
export function showHeader(pageData, language, translate) {
  document.title = `${translate("page.title")} — ${pageData.story.key}`
  getElement("story").textContent = translate("page.subject", pageData.story)
  const approval = getElement("approval")
  approval.textContent = translate(`approval.${pageData.approval.state}`, {
    date: pageData.approval.at ?? "",
  })
  approval.classList.toggle("approved", pageData.approval.state === "approved")
  const { fingerprint } = pageData
  getElement("fingerprint").textContent = [
    fingerprint.gitCommit
      ? translate("fingerprint.commit", { commit: fingerprint.gitCommit })
      : translate("fingerprint.noCommit"),
    ...fingerprint.specs.map((specs) =>
      translate("fingerprint.specs", {
        file: specs.file,
        date: specs.approvedOn,
      }),
    ),
    translate("fingerprint.tool", { tool: pageData.settings.tool }),
  ].join(" · ")

  const settingsButton = getElement("settings-button")
  const settingsPanel = getElement("page-settings")
  settingsButton.addEventListener("click", () =>
    showPageSettings(!isPageSettingsOpen()),
  )
  document.addEventListener("click", (event) => {
    const clicked = /** @type {Node} */ (event.target)
    if (!settingsPanel.contains(clicked) && !settingsButton.contains(clicked))
      showPageSettings(false)
  })

  const languageChoice = /** @type {HTMLSelectElement} */ (
    getElement("language-choice")
  )
  for (const [code, name] of Object.entries(PAGE_LANGUAGES))
    languageChoice.append(new Option(name, code, false, code === language))
  // The page is drawn once, in one language: picking another draws it again.
  languageChoice.addEventListener("change", () => {
    keep(LANGUAGE_STORAGE_KEY, languageChoice.value)
    location.reload()
  })
}
