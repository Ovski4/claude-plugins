// @ts-check
// What the browser keeps for the developer from one visit to the next. Some browsers keep
// nothing for a page opened from a file: the page then works without it.

/**
 * @param {string} storageKey
 * @returns {string | null} null when nothing is kept under that name
 */
export function readKept(storageKey) {
  try {
    return localStorage.getItem(storageKey)
  } catch {
    return null
  }
}

/**
 * @param {string} storageKey
 * @param {string} value
 */
export function keep(storageKey, value) {
  try {
    localStorage.setItem(storageKey, value)
  } catch {
    // Nothing is kept: the choice holds until the page is closed.
  }
}
