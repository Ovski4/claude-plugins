// @ts-check
// The snapshot of a plan opened in a real browser, for the end-to-end tests: the real
// commands write the page in a repository built for the test, and Firefox opens it.
import { firefox } from "playwright"
import { createRepoWithFilledPlan } from "../support/repoWithPlan.mjs"

// Wide enough for the breakdown beside the panel of the picked leaf.
const WINDOW_SIZE = { width: 1500, height: 900 }

/**
 * Opens a browser on the page of a story's plan. Nothing is loaded yet: `takeSnapshot`
 * writes the page from the plan as it is, and loads it.
 * @param {import("node:test").TestContext} testContext
 * @param {object} story
 * @param {import("../support/temporaryRepo.mjs").TemporaryRepo} story.repo
 * @param {string} story.planFolder
 * @param {string} story.storyKey
 */
export async function openBrowserOnPlan(
  testContext,
  { repo, planFolder, storyKey },
) {
  const browser = await firefox.launch()
  testContext.after(() => browser.close())
  const page = await browser.newPage({ viewport: WINDOW_SIZE })
  /** @type {string[]} */
  const scriptErrors = []
  page.on("pageerror", (error) => scriptErrors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") scriptErrors.push(message.text())
  })
  const takeSnapshot = async () => {
    const { exitCode, errorOutput } = repo.runPrTree("", "snapshot", storyKey)
    if (exitCode !== 0) throw new Error(errorOutput)
    await page.goto(`file://${planFolder}/snapshot.html`)
  }
  return { page, scriptErrors, takeSnapshot }
}

/**
 * The fixtures' plan of two leaves, rendered, with its page loaded.
 * @param {import("node:test").TestContext} testContext
 */
export async function openSnapshotInBrowser(testContext) {
  const repoWithPlan = createRepoWithFilledPlan(testContext)
  repoWithPlan.runPlan("render", "NC-1499")
  const pageOnPlan = await openBrowserOnPlan(testContext, {
    ...repoWithPlan,
    storyKey: "NC-1499",
  })
  await pageOnPlan.takeSnapshot()
  return { ...repoWithPlan, ...pageOnPlan }
}
