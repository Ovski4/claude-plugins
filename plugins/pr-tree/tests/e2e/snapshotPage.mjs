// @ts-check
// The snapshot of a plan opened in a real browser, for the end-to-end tests: the real
// commands write the page in a repository built for the test, and Firefox opens it.
import { firefox } from "playwright"
import { createRepoWithFilledPlan } from "../support/repoWithPlan.mjs"

/**
 * @param {import("node:test").TestContext} testContext
 * @param {object} [options]
 * @param {(plan: import("../../scripts/lib/plan.mjs").Plan) => import("../../scripts/lib/plan.mjs").Plan} [options.changePlan]
 *   what the orchestrator wrote in plan.json, from the fixtures' plan
 * @param {{ width: number, height: number }} [options.viewport]
 */
export async function openSnapshotInBrowser(
  testContext,
  { changePlan = (plan) => plan, viewport = { width: 1500, height: 900 } } = {},
) {
  const repoWithPlan = createRepoWithFilledPlan(testContext)
  const { repo, planFolder, plan, writePlan, runPlan } = repoWithPlan
  writePlan(changePlan(plan))
  runPlan("render", "NC-1499")
  const browser = await firefox.launch()
  testContext.after(() => browser.close())
  const page = await browser.newPage({ viewport })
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
