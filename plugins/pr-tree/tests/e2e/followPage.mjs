// @ts-check
// The Follow view of a story opened in a real browser, for the end-to-end tests: the real
// server runs on the test's repository, and Firefox opens the page it serves.
import assert from "node:assert/strict"
import { firefox } from "playwright"
import { startServerOfRepo } from "../support/runningServer.mjs"

// Wide enough for the tree beside the panel of the picked leaf.
const WINDOW_SIZE = { width: 1500, height: 900 }
// The server reads the state again this often while the page listens: short, so that
// the test does not wait the 10 seconds of a real server.
const REFRESH_MS = 200

/**
 * Starts the server, then opens the page on the Follow view of NC-1499 and marks it, so
 * that the test can tell the page was never loaded again.
 * @param {import("node:test").TestContext} testContext
 * @param {import("../support/temporaryRepo.mjs").TemporaryRepo} repo
 * @param {object} [options]
 * @param {number} [options.refreshMs] how often the server reads the state again while
 *   the page listens
 */
export async function openFollowViewInBrowser(
  testContext,
  repo,
  { refreshMs = REFRESH_MS } = {},
) {
  const server = await startServerOfRepo(testContext, repo, {
    refreshMs,
    reuseMs: 0,
  })
  const browser = await firefox.launch()
  testContext.after(() => browser.close())
  const page = await browser.newPage({ viewport: WINDOW_SIZE })
  /** @type {string[]} */
  const scriptErrors = []
  page.on("pageerror", (error) => scriptErrors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") scriptErrors.push(message.text())
  })
  await page.goto(`${server.origin}/?t=${server.token}&story=NC-1499#follow`)
  // Lost if the page were loaded again.
  await page.evaluate(() => document.body.setAttribute("data-loaded-once", ""))

  /**
   * Waits until the page shows a text, as a developer who watches it would.
   * @param {string} selector
   * @param {string | RegExp} expected the whole text of the element
   */
  const expectPageToShow = async (selector, expected) => {
    const shown = page.locator(selector)
    await shown
      .filter({ hasText: expected })
      .waitFor({ timeout: 10_000 })
      .catch(() => {})
    const text = (await shown.textContent()) ?? ""
    if (typeof expected === "string") assert.equal(text, expected)
    else assert.match(text, expected)
  }
  const assertLoadedOnce = async () =>
    assert.equal(await page.locator("body[data-loaded-once]").count(), 1)
  return { page, server, scriptErrors, expectPageToShow, assertLoadedOnce }
}
