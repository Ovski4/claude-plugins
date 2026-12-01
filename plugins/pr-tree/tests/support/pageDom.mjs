// @ts-check
// The page in a document without a browser (jsdom), for the tests of what its scripts
// draw and do. The scripts are loaded as the modules they are, so that their coverage is
// measured; they find the document, the browser's memory and the address where a
// browser gives them: on the global object.
import { JSDOM } from "jsdom"
import { buildStandalonePage } from "../../scripts/lib/standalonePage.mjs"

/**
 * @param {object} input
 * @param {import("../../scripts/lib/planPageData.mjs").PlanPageData} input.pageData
 * @param {"fr" | "en"} [input.projectLanguage]
 * @param {Record<string, string>} [input.kept] what the browser kept from earlier visits
 * @returns {Promise<{ document: Document, window: import("jsdom").DOMWindow, reloads: { count: number } }>}
 *   the page once its scripts drew it; `reloads.count` is how many times it asked to be
 *   loaded again
 */
export async function openPage({
  pageData,
  projectLanguage = "fr",
  kept = {},
}) {
  // Its scripts are not run by jsdom: the test loads them itself, as modules.
  const { window } = new JSDOM(
    buildStandalonePage({ projectLanguage, pageData }),
    { url: "https://pr-tree.test/snapshot.html" },
  )
  for (const [storageKey, value] of Object.entries(kept))
    window.localStorage.setItem(storageKey, value)
  const reloads = { count: 0 }
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    location: { reload: () => (reloads.count += 1) },
    Option: window.Option,
    Node: window.Node,
    HTMLElement: window.HTMLElement,
  })
  const { startPage } = await import("../../scripts/page/scripts/main.mjs")
  startPage()
  return { document: window.document, window, reloads }
}
