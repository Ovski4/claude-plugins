// @ts-check
// The snapshot of a plan opened in a real browser, for the end-to-end tests: the real
// commands write the page in a repository built for the test, and Firefox opens it.
import { firefox } from "playwright"
import { createRepoWithFilledPlan } from "../support/repoWithPlan.mjs"

// Wide enough for the breakdown beside the panel of the picked leaf.
const WINDOW_SIZE = { width: 1500, height: 900 }

/** @param {import("node:test").TestContext} testContext */
export async function openSnapshotInBrowser(testContext) {
  const repoWithPlan = createRepoWithFilledPlan(testContext)
  const { repo, planFolder, runPlan } = repoWithPlan
  runPlan("render", "NC-1499")
  const browser = await firefox.launch()
  testContext.after(() => browser.close())
  const page = await browser.newPage({ viewport: WINDOW_SIZE })
  /** @type {string[]} */
  const scriptErrors = []
  page.on("pageerror", (error) => scriptErrors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") scriptErrors.push(message.text())
  })
  /** Writes the page again from the plan as it is, and loads it. */
  const takeSnapshot = async () => {
    const { exitCode, errorOutput } = repo.runPrTree("", "snapshot", "NC-1499")
    if (exitCode !== 0) throw new Error(errorOutput)
    await page.goto(`file://${planFolder}/snapshot.html`)
  }
  await takeSnapshot()
  return { ...repoWithPlan, page, scriptErrors, takeSnapshot }
}
