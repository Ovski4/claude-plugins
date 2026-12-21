// @ts-check
// End to end, on the breakdown of a real story (tests/fixtures/week-planning): the whole
// way of a plan, from a draft that breaks a rule to plan.md. The test plays the
// orchestrator, with the real commands; the developer reads and answers in Firefox.
// Run with `npm run e2e`.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  changeLeaf,
  createRepoWithWeekPlanningStory,
} from "../support/weekPlanningStory.mjs"
import { openBrowserOnPlan } from "./snapshotPage.mjs"

test("a plan that breaks a rule is fixed, corrected by the developer from the page, approved with their words, and written as plan.md; a later change is listed and approved alone", async (testContext) => {
  const story = createRepoWithWeekPlanningStory(testContext)
  const { plan, writePlan, readPlan, run, readText } = story
  const { page, scriptErrors, takeSnapshot } = await openBrowserOnPlan(
    testContext,
    story,
  )
  /**
   * @param {string} leafId
   * @param {Partial<import("../../scripts/lib/plan.mjs").Leaf>} changes
   */
  const changeLeafOfPlan = (leafId, changes) =>
    writePlan(changeLeaf(readPlan(), leafId, changes))
  /** @param {string} leafId */
  const stateOf = (leafId) =>
    page.locator(`tr[data-leaf="${leafId}"] .leaf-state`).textContent()

  // The orchestrator's first plan has a leaf over the line target: the render refuses
  // it, and the page says which leaf and why, without offering the approval.
  changeLeafOfPlan("5.2", { estimateLines: 450 })
  assert.equal(run("plan", "render", story.storyKey).exitCode, 3)
  await takeSnapshot()
  assert.equal(await page.locator("#approval").textContent(), "Draft")
  assert.deepEqual(
    await page.locator("#breakdown tr.target-branch code").allTextContents(),
    ["feature/NC-1518", "feature/NC-1520", "feature/NC-1521", "main"],
  )
  assert.equal(await page.locator("#breakdown tr[data-leaf]").count(), 9)
  assert.equal(await stateOf("5.2"), "Over the target")
  assert.equal(
    await page
      .locator('tr[data-leaf="5.2"] input[type="checkbox"]')
      .isDisabled(),
    true,
  )
  await page.locator('tr[data-leaf="5.2"] .leaf-pick').click()
  assert.match(
    (await page.locator("#leaf-panel .problems li").textContent()) ?? "",
    /^A leaf's estimate is not over the plan's line target.* \(450\)$/,
  )
  assert.equal(await page.locator("#approve-button").isHidden(), true)
  assert.equal(
    await page.locator("#approval-status").textContent(),
    "The plan breaks rules: it cannot be approved.",
  )

  // The orchestrator brings the leaf back under the target and renders again.
  writePlan(plan)
  assert.equal(run("plan", "render", story.storyKey).exitCode, 0)
  await takeSnapshot()
  assert.equal(await stateOf("5.2"), "Ready")
  assert.equal(await page.locator("#approve-button").isVisible(), true)

  // The developer reads the first leaf and ticks it, then asks for a change of another
  // and answers the plan's question another way.
  await page.locator('tr[data-leaf="2.2"] input[type="checkbox"]').check()
  await page.locator('tr[data-leaf="5.2"] .leaf-pick').click()
  await page
    .locator('textarea[data-correction="leaf:5.2"]')
    .fill("The stories of the rows go to a later leaf: 240 lines.")
  await page.locator('tr[data-leaf="2.4"] .leaf-pick').click()
  // A choice is picked from the keyboard: the second option, with the arrow key. The
  // panel is drawn again, and the keyboard stays on the option picked.
  const choices = page.locator('#leaf-panel fieldset input[type="radio"]')
  await choices.first().focus()
  await page.keyboard.press("ArrowRight")
  assert.deepEqual(
    [
      await choices.first().isChecked(),
      await choices.nth(1).isChecked(),
      await choices
        .nth(1)
        .evaluate((choice) => choice === document.activeElement),
    ],
    [false, true, true],
  )
  assert.equal(await page.locator("#approve-button").isHidden(), true)
  await page.locator("#feedback-hand-over").click()
  const correctionsText = await page.locator("#feedback-text").inputValue()
  assert.match(
    correctionsText,
    /^Corrections to the plan of NC-1499 \(plan [0-9a-f]{8}\):\n- leaf 5\.2: The stories of the rows go to a later leaf: 240 lines\.\n- question p1: option 1, "In the backend, in a new route"\nApply them to plan\.json\./,
  )

  // The orchestrator applies what the pasted text says, and names the corrected leaf.
  const words = /^- leaf 5\.2: (.*)$/m.exec(correctionsText)?.[1] ?? ""
  const answer = Number(
    /^- question p1: option (\d)/m.exec(correctionsText)?.[1],
  )
  changeLeafOfPlan("5.2", { estimateLines: 240, decidedBy: "developer" })
  writePlan({
    ...readPlan(),
    developerDecisions: [...plan.developerDecisions, words],
    questions: plan.questions.map((question) => ({ ...question, answer })),
  })
  // A correction given in the conversation is recorded first: the render takes
  // --corrected only for a leaf whose correction waits in the inbox.
  const correctionRecorded = run(
    "inbox",
    "add",
    story.storyKey,
    "--type",
    "plan-correction",
    "--leaf",
    "5.2",
    "--words",
    words,
  )
  assert.equal(correctionRecorded.exitCode, 0)
  assert.equal(
    run("plan", "render", story.storyKey, "--corrected", "5.2").exitCode,
    0,
  )
  const idOfCorrectionRecorded =
    /: (\S+) \(plan-correction/.exec(correctionRecorded.output)?.[1] ?? ""
  assert.equal(
    run("inbox", "done", story.storyKey, idOfCorrectionRecorded).exitCode,
    0,
  )
  await takeSnapshot()
  assert.equal(await page.locator("#feedback-lines li").count(), 0)
  // The leaf read before the corrections did not change: its tick is kept.
  assert.equal(
    await page
      .locator('tr[data-leaf="2.2"] input[type="checkbox"]')
      .isChecked(),
    true,
  )
  assert.equal(
    await page.locator('tr[data-leaf="5.2"] td').nth(3).textContent(),
    "240",
  )
  assert.ok(
    (
      await page.locator("#plan-facts ul.developer-words").textContent()
    )?.includes(words),
  )

  // The developer approves: the page gives the message, their message approves.
  await page.locator("#approve-button").click()
  await page.locator("#approval-agreed").check()
  await page.locator("#approval-confirm").click()
  const approvalText = await page.locator("#feedback-text").inputValue()
  const authorization = /« (.*) »/.exec(approvalText)?.[1] ?? ""
  assert.match(authorization, /^For this plan only, I authorize the agents /)
  assert.equal(
    run("plan", "approve", story.storyKey, "--authorization", authorization)
      .exitCode,
    0,
  )
  const planSummary = readText("plan.md")
  assert.ok(planSummary.includes(`« ${authorization} »`))
  assert.ok(planSummary.includes(words))
  assert.match(readText("briefs/5.2.md"), /For this plan only, I authorize/)

  await takeSnapshot()
  assert.match(
    (await page.locator("#approval").textContent()) ?? "",
    /^Plan approved on \d{4}-\d\d-\d\d$/,
  )
  assert.equal(
    await page.locator("#approval-status").textContent(),
    "The plan is approved.",
  )

  // The plan changes after its approval: the page lists what changed, and the
  // developer approves that alone. Their authorization stays.
  changeLeafOfPlan("2.2", { estimateLines: 70 })
  const renderOfChange = run("plan", "render", story.storyKey)
  assert.equal(renderOfChange.errorOutput, "")
  assert.match(
    renderOfChange.output,
    /\nSince the plan the developer approved on \d{4}-\d\d-\d\d:\n- leaves changed: 2\.2 \(estimateLines\)\n/,
  )
  await takeSnapshot()
  assert.match(
    (await page.locator("#plan-change > li").allTextContents()).join("\n"),
    /^Leaf changed: 2\.2 · .*estimateLines: \d+ → 70$/,
  )
  assert.equal(
    await page.locator("#approve-button").textContent(),
    "Approve the change",
  )
  // Their tick of the leaf that changed is gone: they read it again first.
  const tickOfChangedLeaf = page.locator(
    'tr[data-leaf="2.2"] input[type="checkbox"]',
  )
  assert.equal(await tickOfChangedLeaf.isChecked(), false)
  await tickOfChangedLeaf.check()
  await page.locator("#approve-button").click()
  await page.locator("#approval-agreed").check()
  await page.locator("#approval-confirm").click()
  const changeApprovalText = await page.locator("#feedback-text").inputValue()
  assert.match(changeApprovalText, /^I approve the change of the plan of /)
  const wordsApprovingChange = /« (.*) »/.exec(changeApprovalText)?.[1] ?? ""
  assert.match(
    run("plan", "approve", story.storyKey, "--change", wordsApprovingChange)
      .output,
    /^The change of the plan of \S+ is approved \(leaves changed: 2\.2 \(estimateLines\)\)\. The developer's authorization of \d{4}-\d\d-\d\d is kept: « For this plan only, I authorize the agents /,
  )
  await takeSnapshot()
  assert.equal(await page.locator("#plan-change").isHidden(), true)
  assert.equal(
    await page.locator("#approval-status").textContent(),
    "The plan is approved.",
  )
  assert.deepEqual(scriptErrors, [])
})
