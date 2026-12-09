// @ts-check
// The page in a document without a browser (jsdom), for the tests of what its scripts
// draw and do. The scripts are loaded as the modules they are, so that their coverage is
// measured; they find the document, the browser's memory and the address where a
// browser gives them: on the global object.
import { JSDOM } from "jsdom"
import { buildStandalonePage } from "../../scripts/lib/standalonePage.mjs"

/**
 * @typedef {object} OpenedPage the page once its scripts drew it
 * @property {Document} document
 * @property {import("jsdom").DOMWindow} window
 * @property {{ count: number }} reloads how many times the page asked to be loaded again
 * @property {string[]} copiedTexts what the page put in the clipboard
 * @property {Element[]} scrolledIntoView the elements the page brought into view
 * @property {(id: string) => HTMLElement} get the element with that id
 * @property {(selector: string) => HTMLElement} find the first element matching a selector
 * @property {(selector: string) => HTMLElement[]} findAll
 * @property {(field: HTMLElement, value: string, eventName?: string) => void} fill writes
 *   in a field as the developer does: its value, then the event the browser sends
 * @property {(key: string) => void} press presses a key on the page
 * @property {(hash: string) => void} goToAddressHash changes what follows the page's
 *   address, as the browser's "back" does
 * @property {() => Promise<void>} settle lets what the page awaits finish
 */

/**
 * @param {object} input
 * @param {import("../../scripts/lib/planPage.mjs").PageData} input.pageData
 * @param {"fr" | "en"} [input.projectLanguage]
 * @param {Record<string, string>} [input.kept] what the browser kept from earlier visits
 * @param {"works" | "refuses"} [input.clipboard] whether the browser lets the page copy
 * @param {string} [input.addressHash] what follows the page's address: "#follow"
 * @param {typeof fetch} [input.fetch] what answers the page's requests to its server
 * @returns {Promise<OpenedPage>}
 */
export async function openPage({
  pageData,
  projectLanguage = "fr",
  kept = {},
  clipboard = "works",
  addressHash = "",
  fetch: fetchOfPage,
}) {
  // Its scripts are not run by jsdom: the test loads them itself, as modules.
  const { window } = new JSDOM(
    buildStandalonePage({ projectLanguage, pageData }),
    { url: "https://pr-tree.test/snapshot.html" },
  )
  for (const [storageKey, value] of Object.entries(kept))
    window.localStorage.setItem(storageKey, value)
  const reloads = { count: 0 }
  /** @type {string[]} */
  const copiedTexts = []
  /** @type {Element[]} */
  const scrolledIntoView = []
  // What jsdom does not have: bringing an element into view, and telling its size.
  window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
    scrolledIntoView.push(this)
  }
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    location: { reload: () => (reloads.count += 1), hash: addressHash },
    fetch: fetchOfPage,
    Option: window.Option,
    Node: window.Node,
    HTMLElement: window.HTMLElement,
    ResizeObserver: class {
      /** @param {() => void} whenResized */
      constructor(whenResized) {
        this.whenResized = whenResized
      }
      observe() {
        this.whenResized()
      }
    },
  })
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        /** @param {string} text */
        async writeText(text) {
          if (clipboard === "refuses") throw new Error("not allowed")
          copiedTexts.push(text)
        },
      },
    },
  })
  const { startPage } = await import("../../scripts/page/scripts/main.mjs")
  startPage()
  const { document } = window
  /** @param {string} selector */
  const find = (selector) => {
    const element = document.querySelector(selector)
    if (!element) throw new Error(`The page has no element "${selector}".`)
    return /** @type {HTMLElement} */ (element)
  }
  return {
    document,
    window,
    reloads,
    copiedTexts,
    scrolledIntoView,
    get: (id) => find(`#${id}`),
    find,
    findAll: (selector) =>
      /** @type {HTMLElement[]} */ ([...document.querySelectorAll(selector)]),
    fill(field, value, eventName = "input") {
      ;/** @type {HTMLInputElement} */ (field).value = value
      field.dispatchEvent(new window.Event(eventName, { bubbles: true }))
    },
    press: (key) =>
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key })),
    goToAddressHash(hash) {
      location.hash = hash
      window.dispatchEvent(new window.Event("hashchange"))
    },
    settle: () => new Promise((resolve) => setImmediate(resolve)),
  }
}

/**
 * @param {Element[]} elements
 * @returns {(string | null)[]} the text of each
 */
export const readTexts = (elements) =>
  elements.map((element) => element.textContent)
