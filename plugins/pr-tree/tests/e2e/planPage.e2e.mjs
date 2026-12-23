// @ts-check
// End to end: the commands of the plan write a page, and a developer reads it in Firefox.
// Run with `npm run e2e`. These tests are not part of the coverage figure.
import assert from "node:assert/strict"
import { test } from "node:test"
import { assertButtonsReactToPointer } from "./buttonsUnderPointer.mjs"
import { openSnapshotInBrowser } from "./snapshotPage.mjs"

test("the snapshot of a draft opens without a server and without a script error, in the repo's language then in the one picked", async (testContext) => {
  const { page, scriptErrors } = await openSnapshotInBrowser(testContext)
  // The draft breaks no rule: its approval is the one move that waits for the developer.
  assert.equal(await page.title(), "(1) PR tree — NC-1499")
  assert.equal(await page.locator("h1").textContent(), "PR tree")
  assert.equal(await page.locator("#approval").textContent(), "Draft")

  await page.locator("#settings-button").click()
  await page.locator("#language-choice").selectOption("fr")
  await page.waitForFunction(() => document.documentElement.lang === "fr")
  assert.equal(await page.locator("h1").textContent(), "Arbre des PRs")
  assert.equal(await page.locator("#approval").textContent(), "Brouillon")
  assert.deepEqual(scriptErrors, [])
})

test("a developer reads a leaf, asks for a change and gets the text to paste; the plan corrected and rendered again shows the page without it", async (testContext) => {
  const { repo, page, scriptErrors, plan, writePlan, runPlan, takeSnapshot } =
    await openSnapshotInBrowser(testContext)
  assert.deepEqual(
    await page.locator("#breakdown tr[data-leaf] .leaf-pick").allTextContents(),
    ["4.1 · Planning types", "4.2 · Compact day timeline"],
  )
  await page.locator('tr[data-leaf="4.2"] .leaf-pick').click()
  await page.locator("#brief-read").click()
  await assertButtonsReactToPointer(page, "#brief-dialog")
  assert.match(
    (await page.locator("#brief-text").textContent()) ?? "",
    /^You write ONE leaf of the story NC-1499 /,
  )
  await page.keyboard.press("Escape")
  await page
    .locator('textarea[data-correction="leaf:4.2"]')
    .fill("Estimate it at 150 lines.")
  await assertButtonsReactToPointer(page, "body")
  await page.locator("#feedback-hand-over").click()
  assert.match(
    await page.locator("#feedback-text").inputValue(),
    /^Corrections to the plan of NC-1499 \(plan [0-9a-f]{8}\):\n- leaf 4\.2: Estimate it at 150 lines\.\n/,
  )

  // The orchestrator applies the correction and renders: the page of the new version
  // starts without the correction, and offers the approval.
  writePlan({
    ...plan,
    developerDecisions: ["Estimate it at 150 lines."],
    leaves: [
      plan.leaves[0],
      { ...plan.leaves[1], estimateLines: 150, decidedBy: "developer" },
    ],
  })
  // The correction pasted in the conversation is recorded before the render names it,
  // and marked as acted on after: the approval waits for nothing else.
  const correctionRecorded = repo.runPrTree(
    "",
    "inbox",
    "add",
    "NC-1499",
    "--type",
    "plan-correction",
    "--leaf",
    "4.2",
    "--words",
    "Estimate it at 150 lines.",
  )
  assert.equal(correctionRecorded.exitCode, 0)
  assert.equal(runPlan("render", "NC-1499", "--corrected", "4.2").exitCode, 0)
  const idOfCorrectionRecorded =
    /: (\S+) \(plan-correction/.exec(correctionRecorded.output)?.[1] ?? ""
  assert.equal(
    repo.runPrTree("", "inbox", "done", "NC-1499", idOfCorrectionRecorded)
      .exitCode,
    0,
  )
  await takeSnapshot()
  assert.equal(await page.locator("#feedback-lines li").count(), 0)
  assert.equal(
    await page.locator('tr[data-leaf="4.2"] td').nth(3).textContent(),
    "150",
  )
  await page.locator("#approve-button").click()
  await page.locator("#approval-agreed").check()
  await assertButtonsReactToPointer(page, "#approval-dialog")
  await page.locator("#approval-confirm").click()
  assert.match(
    await page.locator("#feedback-text").inputValue(),
    /^I approve the plan of NC-1499 \(plan [0-9a-f]{8}\)\.\nMy authorization, in my own words: « For this plan only, /,
  )
  assert.deepEqual(scriptErrors, [])
})
