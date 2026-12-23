// @ts-check
// Moves the pointer over every button of a part of the page, in a real browser: only a
// browser applies `:hover`, and tells which of two rules wins.
import assert from "node:assert/strict"

// What takes a click: a button, the title of a fold, a radio button drawn as a card.
const CLICKABLE = "button, summary, label:has(input[type='radio'])"
// The least contrast between a text and its background that WCAG AA accepts.
const LEAST_CONTRAST = 4.5

/**
 * Checks that every button shown reacts to the pointer and stays readable under it. The
 * buttons that a click does nothing more to are left out: disabled, or already picked.
 * @param {import("playwright").Page} page
 * @param {string} partOfPage selector of the part whose buttons are checked: the open
 *   dialog when there is one, since its veil covers the other buttons
 */
export async function assertButtonsReactToPointer(page, partOfPage) {
  const buttons = await page.locator(partOfPage).locator(CLICKABLE).all()
  /** @type {string[]} */
  const problems = []
  let checkedCount = 0
  for (const button of buttons) {
    if (!(await button.isVisible()) || (await button.evaluate(isInert)))
      continue
    await page.mouse.move(0, 0)
    const atRest = await button.evaluate(readLook)
    await button.hover()
    const underPointer = await button.evaluate(readLook)
    checkedCount += 1
    if (underPointer.look === atRest.look)
      problems.push(`${atRest.name}: nothing changes under the pointer`)
    if (underPointer.contrast < LEAST_CONTRAST)
      problems.push(
        `${atRest.name}: contrast of ${underPointer.contrast.toFixed(1)} under the pointer`,
      )
  }
  await page.mouse.move(0, 0)
  assert.ok(checkedCount > 0, `no button to check in ${partOfPage}`)
  assert.deepEqual(problems, [])
}

/**
 * Runs in the page.
 * @param {Element} button
 */
const isInert = (button) =>
  button.matches(
    ":disabled, [aria-disabled='true'], [aria-selected='true'], [aria-current], :has(input:checked)",
  )

/**
 * Runs in the page: it can use nothing declared outside of it.
 * @param {Element} button
 * @returns {{ name: string, look: string, contrast: number }}
 */
function readLook(button) {
  /** @param {string} color as the browser computes it: "rgb(15, 23, 42)" */
  const readChannels = (color) => (color.match(/[\d.]+/g) ?? []).map(Number)
  /** @param {string} color */
  const computeLuminance = (color) => {
    const [red, green, blue] = readChannels(color).map((channel) => {
      const share = channel / 255
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  /** @param {Element | null} element */
  const findBackground = (element) => {
    for (let each = element; each; each = each.parentElement) {
      const { backgroundColor } = getComputedStyle(each)
      if (readChannels(backgroundColor)[3] !== 0) return backgroundColor
    }
    return "rgb(255, 255, 255)"
  }
  const { color, borderColor, textDecorationLine } = getComputedStyle(button)
  const background = findBackground(button)
  const [darker, lighter] = [color, background]
    .map(computeLuminance)
    .sort((one, other) => one - other)
  return {
    name: `${button.tagName.toLowerCase()}.${button.className || button.id} « ${button.textContent?.trim()} »`,
    look: [color, background, borderColor, textDecorationLine].join(" | "),
    contrast: (lighter + 0.05) / (darker + 0.05),
  }
}
