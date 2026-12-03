// @ts-check
// End to end, the acceptance of the loop: on a story planned and approved with the real
// commands, the developer picks the wave in the Follow view and the orchestrator
// launches it through `pr-tree wait`; the leaf's agent asks a question, the developer
// answers it in the page and the orchestrator applies the answer. The orchestrator only
// runs what `wait` tells it to: no state is rebuilt by hand. GitHub is played by the
// stand-in for `gh`; the page is loaded once. Run with `npm run e2e`.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { firefox } from "playwright"
import { createRepoWithApprovedStory } from "../support/approvedStory.mjs"
import {
  buildPullRequestNode,
  writeGithubAnswers,
} from "../support/githubFixtures.mjs"
import { startServerOfRepo } from "../support/runningServer.mjs"

// Wide enough for the tree beside the panel of the picked leaf.
const WINDOW_SIZE = { width: 1500, height: 900 }
// The server reads the state again this often while the page listens: short, so that
// the test does not wait the 10 seconds of a real server.
const REFRESH_MS = 200
const LEAF_BRANCH = "NC-1520-planning-types"
const QUESTION_ID = "4.1/1"
const QUESTION_TEXT = "Does a slot that ends the day end at 24:00 or at 23:59?"
const ANSWER_WORDS = "Write it 24:00, as the designer draws it."

/**
 * @param {string} waitOutput what `pr-tree wait` printed
 * @param {string} itemType the item whose commands are wanted
 * @returns {string[][]} the words of each pr-tree command of the item's `Do:` line,
 *   "pr-tree" left out, in the order to run them
 */
function listCommandsOfItem(waitOutput, itemType) {
  const lines = waitOutput.split("\n")
  const itemLine = lines.findIndex((line) =>
    new RegExp(`^\\d+\\. ${itemType}: `).test(line),
  )
  assert.notEqual(itemLine, -1, `no ${itemType} item in:\n${waitOutput}`)
  const doLine = lines[itemLine + 1]
  assert.match(doLine, /^ {3}Do: /)
  return [...doLine.matchAll(/pr-tree ([^;]+)/g)].map(([, words]) =>
    words.trim().split(" "),
  )
}

test("a wave picked in the page is launched by the orchestrator through wait, and a question answered in the page is applied, the page following each change by itself", async (testContext) => {
  const { repo, mustPass } = createRepoWithApprovedStory(testContext)
  const server = await startServerOfRepo(testContext, repo, {
    refreshMs: REFRESH_MS,
    reuseMs: 0,
  })
  const browser = await firefox.launch()
  testContext.after(() => browser.close())
  const page = await browser.newPage({ viewport: WINDOW_SIZE })
  /** @type {string[]} */
  const scriptErrors = []
  page.on("pageerror", (error) => scriptErrors.push(error.message))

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
  /** Started before the developer's move: it must end because of it. */
  const startWaiting = () =>
    repo.startPrTree("", "wait", "NC-1499", "--timeout", "30", "--poll", "1")
  /** @param {string[]} words what follows "pr-tree", run from the main checkout */
  const runAsOrchestrator = (...words) => {
    const outcome = repo.runPrTree("", ...words)
    mustPass(outcome)
    return outcome.output
  }
  const leafRow = 'tr[data-followed-leaf="4.1"]'

  // The page opens on the Follow view: the plan is approved, no agent is at work.
  await page.goto(`${server.origin}/?t=${server.token}&story=NC-1499#follow`)
  // Lost if the page were loaded again.
  await page.evaluate(() => document.body.setAttribute("data-loaded-once", ""))
  await expectPageToShow("#live-text", /^Live · read /)
  await expectPageToShow(`${leafRow} .node-status`, "Ready to launch")
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    "Pick the wave2 free slots4.1 · Planning typesLaunch these leaves",
  ])

  // The developer launches the proposed pick, the leaf 4.1: the leaf 4.2 needs it.
  const waitingForThePick = startWaiting()
  const waveCard = '#queue [data-queue="pick-wave"]'
  assert.equal(
    await page.locator(`${waveCard} [data-wave-leaf="4.1"]`).isChecked(),
    true,
  )
  // The note "Wave sent" lasts only until the server's next state, a few hundred
  // milliseconds: the end of the wait is what proves the pick reached the inbox.
  await page.locator(`${waveCard} [data-hand-over="wave"]`).click()

  // The wait ends on the pick; the orchestrator runs what it says, and nothing else.
  const pickWaited = await waitingForThePick
  assert.equal(pickWaited.exitCode, 0, pickWaited.errorOutput)
  assert.match(
    pickWaited.output,
    /^What waits for the orchestrator on NC-1499, in the order to do it:\n1\. launch: the developer picked the leaf 4\.1 to launch, and a slot is free\n {3}Do: pr-tree launch 4\.1 --story NC-1499; start the agent on the brief the command prints; pr-tree inbox done NC-1499 \S+\n$/,
  )
  const launchCommands = listCommandsOfItem(pickWaited.output, "launch")
  assert.deepEqual(
    launchCommands.map((words) => words.slice(0, 2)),
    [
      ["launch", "4.1"],
      ["inbox", "done"],
    ],
  )
  const launchOutput = runAsOrchestrator(...launchCommands[0])
  const worktree = /** @type {RegExpMatchArray} */ (
    launchOutput.match(/worktree (\S+),/)
  )[1]
  runAsOrchestrator(...launchCommands[1])
  await expectPageToShow(`${leafRow} .node-status`, "Running: Worktree setup")
  assert.equal(
    await page.locator("#follow-summary").textContent(),
    "1 of 2 agents at work · Merged PRs: 0 of 2",
  )
  assert.equal(await page.locator(waveCard).count(), 0)

  // The leaf's agent does its steps, opens its draft pull request, and asks a question
  // in its report.
  /** @param {string[]} words what follows "pr-tree", run from the leaf's worktree */
  const runAsAgent = (...words) => mustPass(repo.runPrTree(worktree, ...words))
  runAsAgent("run", "setup")
  repo.write(
    path.join(worktree, "services/frontend/src/planning.ts"),
    "export type PlanningSlot = { start: string, end: string }\n",
  )
  const leafCommit = repo.commitAll(
    worktree,
    "feat(frontend): planning types | NC-1520",
  )
  runAsAgent("run", "checks")
  const besideRepo = path.dirname(repo.root)
  for (const step of ["simplify", "review"]) {
    repo.write(path.join(besideRepo, `${step}.json`), {
      step,
      target: {
        base: repo.git("", "rev-parse", "origin/feature/NC-1520"),
        head: leafCommit,
      },
      findings: [],
    })
    runAsAgent("findings", step, path.join(besideRepo, `${step}.json`))
  }
  runAsAgent("gate")
  writeGithubAnswers(repo, {
    pullRequests: {
      [LEAF_BRANCH]: [
        buildPullRequestNode({
          number: 2104,
          base: "feature/NC-1520",
          headCommit: leafCommit,
        }),
      ],
    },
  })
  repo.write(path.join(besideRepo, "report.json"), {
    prUrl: "https://github.com/example-org/navixis/pull/2104",
    diffLines: 1,
    exports: [
      {
        name: "PlanningSlot",
        signature: "type PlanningSlot = { start: string, end: string }",
        file: "services/frontend/src/planning.ts",
      },
    ],
    tests: [],
    checks: [
      {
        command: "test -f services/frontend/src/planning.ts",
        result: "passed",
      },
    ],
    findings: {
      simplify: { kept: 0, skipped: 0 },
      review: { kept: 0, skipped: 0 },
    },
    questions: [
      {
        id: "q1",
        text: QUESTION_TEXT,
        options: ["At 24:00", "At 23:59"],
        recommended: 0,
      },
    ],
    lockfileChanges: [],
    sharedFilesTouched: [],
    filesTouched: ["services/frontend/src/planning.ts"],
    unsettledChoices: [],
    briefProblems: [],
  })
  runAsAgent("report", path.join(besideRepo, "report.json"))

  // The orchestrator is told the report waits for its check, and checks it.
  const reportWaited = await startWaiting()
  const [checkCommand] = listCommandsOfItem(reportWaited.output, "check-report")
  assert.deepEqual(checkCommand, ["check", "4.1", "--story", "NC-1499"])
  repo.write(path.join(besideRepo, "check.json"), {
    head: leafCommit,
    riskyDiffsRead: [],
    drawingDepartures: "none",
  })
  runAsOrchestrator(
    ...checkCommand,
    "--file",
    path.join(besideRepo, "check.json"),
  )

  // The question is the developer's move: they answer it in the leaf's panel.
  await expectPageToShow(`${leafRow} .node-status`, "Question for you")
  const answerCard = '#queue [data-queue="answer"]'
  assert.equal(
    await page.locator(answerCard).textContent(),
    `Answer4.1 · Planning types${QUESTION_TEXT}holds 1 leaf`,
  )
  const waitingForTheAnswer = startWaiting()
  await page.locator(answerCard).click()
  const questionFields = `#follow-panel fieldset[data-question="${QUESTION_ID}"]`
  await expectPageToShow(`${questionFields} legend`, QUESTION_TEXT)
  // The option's label is what takes the click: the box itself is drawn under it.
  await page
    .locator(questionFields)
    .getByText("At 24:00 (recommended by the agent)", { exact: true })
    .click()
  assert.equal(
    await page
      .locator(`${questionFields} input[type="radio"]`)
      .first()
      .isChecked(),
    true,
  )
  await page.locator(`${questionFields} textarea`).fill(ANSWER_WORDS)
  await page
    .locator(`${questionFields} [data-hand-over="answer:${QUESTION_ID}"]`)
    .click()
  // "Answer sent" lasts only until the server's next state, which says the answer.
  await expectPageToShow(
    `#follow-panel [data-question="${QUESTION_ID}"]`,
    `${QUESTION_TEXT} Your answer: « At 24:00 — ${ANSWER_WORDS} ». The orchestrator applies it.`,
  )
  assert.equal(await page.locator(answerCard).count(), 0)

  // The wait ends on the answer; the orchestrator acts on it: it asks for no change.
  const answerWaited = await waitingForTheAnswer
  assert.equal(answerWaited.exitCode, 0, answerWaited.errorOutput)
  assert.equal(
    answerWaited.output,
    `What waits for the orchestrator on NC-1499, in the order to do it:\n1. apply-answer: the developer answered the question ${QUESTION_ID} « ${QUESTION_TEXT} »: « At 24:00 — ${ANSWER_WORDS} »\n   Do: act on the answer, then: pr-tree question apply NC-1499 ${QUESTION_ID} --how <commit|no-change|new-leaf|designer-asked|brief-note>\n`,
  )
  const [applyCommand] = listCommandsOfItem(answerWaited.output, "apply-answer")
  assert.equal(
    runAsOrchestrator(
      ...applyCommand.map((word) =>
        word.startsWith("<commit|") ? "no-change" : word,
      ),
    ),
    `The answer to the question ${QUESTION_ID} is applied: it asks for no change.\n`,
  )

  // Nothing of the question waits any more: the pull request is the developer's to review.
  await expectPageToShow(`${leafRow} .node-status`, "To review")
  assert.equal(
    await page
      .locator(`#follow-panel [data-question="${QUESTION_ID}"]`)
      .count(),
    0,
  )
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    "Review4.1 · Planning types#2104 · 1 line · quickholds 1 leaf",
  ])
  assert.equal(
    runAsOrchestrator("next", "NC-1499"),
    "Nothing waits for the orchestrator on NC-1499. Run pr-tree wait NC-1499 to be told when something does.\n",
  )
  assert.equal(await page.locator("body[data-loaded-once]").count(), 1)
  assert.deepEqual(scriptErrors, [])
})
