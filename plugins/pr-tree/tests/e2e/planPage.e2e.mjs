// @ts-check
// End to end: the commands of the plan write a page, and a developer reads it in Firefox.
// Run with `npm run e2e`. These tests are not part of the coverage figure.
import assert from "node:assert/strict"
import { test } from "node:test"
import { openSnapshotInBrowser } from "./snapshotPage.mjs"

test("the snapshot of a draft opens without a server and without a script error, in the repo's language then in the one picked", async (testContext) => {
  const { page, scriptErrors } = await openSnapshotInBrowser(testContext)
  assert.equal(await page.title(), "PR tree — NC-1499")
  assert.equal(await page.locator("h1").textContent(), "PR tree")
  assert.equal(await page.locator("#approval").textContent(), "Draft")

  await page.locator("#settings-button").click()
  await page.locator("#language-choice").selectOption("fr")
  await page.waitForFunction(() => document.documentElement.lang === "fr")
  assert.equal(await page.locator("h1").textContent(), "Arbre des PRs")
  assert.equal(await page.locator("#approval").textContent(), "Brouillon")
  assert.deepEqual(scriptErrors, [])
})
