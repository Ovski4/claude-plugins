// @ts-check
// Starts the page: reads what the snapshot wrote in it, picks the language, and draws
// each part. It is the last script pasted into the page.
import { buildTranslate, PAGE_LANGUAGES } from "../pageTexts.mjs"
import { readKept } from "./browserMemory.mjs"
import { getElement, writeNamedTexts } from "./dom.mjs"
import { LANGUAGE_STORAGE_KEY, showHeader } from "./header.mjs"
import { showPlanView } from "./planView.mjs"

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
  /** @type {import("../../lib/planPageData.mjs").PlanPageData} */
  const pageData = JSON.parse(
    /** @type {string} */ (getElement("page-data").textContent),
  )
  const language = pickLanguage()
  document.documentElement.lang = language
  const translate = buildTranslate(language)
  writeNamedTexts(translate)
  showHeader(pageData, language, translate)
  showPlanView(pageData, translate)
}
