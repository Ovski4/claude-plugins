// @ts-check
// How the page's scripts reach and build its elements.

/**
 * @param {string} id
 * @returns {HTMLElement} the element of the page with that id
 */
export const getElement = (id) =>
  /** @type {HTMLElement} */ (document.getElementById(id))

/**
 * @template {keyof HTMLElementTagNameMap} TagName
 * @param {TagName} tagName
 * @param {{ className?: string, text?: string } & Record<string, string | undefined>} [properties]
 *   `className` and `text` are the element's class and text; every other name is an
 *   attribute, left out when its value is undefined
 * @param {(Node | null)[]} [children] null for a child that is not drawn
 * @returns {HTMLElementTagNameMap[TagName]}
 */
export function createElement(tagName, properties = {}, children = []) {
  const { className, text, ...attributes } = properties
  const element = document.createElement(tagName)
  if (className !== undefined) element.className = className
  if (text !== undefined) element.textContent = text
  for (const [name, value] of Object.entries(attributes))
    if (value !== undefined) element.setAttribute(name, value)
  element.append(...children.filter((child) => child !== null))
  return element
}

/**
 * @param {HTMLElement} element
 * @param {(Node | null)[]} children what the element holds from now on; null for a child
 *   that is not drawn
 */
export const replaceContent = (element, children) =>
  element.replaceChildren(...children.filter((child) => child !== null))

/**
 * Writes the texts page.html names in `data-text` and `data-text-aria-label`.
 * @param {import("../pageTexts.mjs").Translate} translate
 */
export function writeNamedTexts(translate) {
  for (const element of document.querySelectorAll("[data-text]"))
    element.textContent = translate(
      /** @type {string} */ (element.getAttribute("data-text")),
    )
  for (const element of document.querySelectorAll("[data-text-aria-label]"))
    element.setAttribute(
      "aria-label",
      translate(
        /** @type {string} */ (element.getAttribute("data-text-aria-label")),
      ),
    )
}
