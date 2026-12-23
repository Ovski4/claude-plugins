// @ts-check
// End to end, the acceptance of the loop: on a story planned and approved with the real
// commands, the developer picks the wave in the Follow view and the orchestrator
// launches it through `pr-tree wait`; the leaf's agent asks two questions and shows what
// they are about, the developer reads it in the page, answers both at once, and the
// orchestrator applies the answers. The orchestrator only
// runs what `wait` tells it to: no state is rebuilt by hand. GitHub is played by the
// stand-in for `gh`; the page is loaded once. Run with `npm run e2e`.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { createRepoWithApprovedStory } from "../support/approvedStory.mjs"
import {
  buildPullRequestNode,
  writeGithubAnswers,
} from "../support/githubFixtures.mjs"
import { assertButtonsReactToPointer } from "./buttonsUnderPointer.mjs"
import { openFollowViewInBrowser } from "./followPage.mjs"

const LEAF_BRANCH = "NC-1520-planning-types"
const QUESTION_ID = "4.1/1"
const QUESTION_TITLE = "End of a slot that ends the day"
const QUESTION_TEXT = "Does a slot that ends the day end at 24:00 or at 23:59?"
const SECOND_QUESTION_ID = "4.1/2"
const SECOND_QUESTION_TEXT = "Is a slot's start inclusive?"
const ANSWER_WORDS = "Write it 24:00, as the designer draws it."
// What the agent shows with its first question: an image, a text and a link.
const IMAGE_FILE = "slot-end.png"
const IMAGE_LABEL = "The last slot of a day, today"
const EXCERPT_LABEL = "The type as it is written"
const EXCERPT_TEXT = "export type PlanningSlot = { start: string, end: string }"
const TRIAL_LABEL = "The test, with 23:59"
const TRIAL_TEXT = "✖ a day is covered whole: one minute is left"
const LINK = {
  label: "Thread of the pull request",
  url: "https://github.com/example-org/navixis/pull/2104#discussion_r1",
}
// An image a browser can draw: one pixel.
const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
)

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

/**
 * @param {string[]} commandWords a command of a `Do:` line
 * @param {string} how what the orchestrator did of the answer
 * @returns {string[]} the command, its `--how <…>` placeholder replaced by `how`
 */
const replaceHowPlaceholder = (commandWords, how) =>
  commandWords.map((word, position) =>
    commandWords[position - 1] === "--how" ? how : word,
  )

test("a wave picked in the page is launched by the orchestrator through wait, and two questions answered at once in the page are applied, the page following each change by itself", async (testContext) => {
  const { repo, mustPass } = createRepoWithApprovedStory(testContext)
  // The page opens on the Follow view: the plan is approved, no agent is at work.
  const { page, scriptErrors, expectPageToShow, assertLoadedOnce } =
    await openFollowViewInBrowser(testContext, repo)
  /** The orchestrator's wait: what it prints is how the orchestrator learns of a move. */
  const startWaiting = () =>
    repo.startPrTree("", "wait", "NC-1499", "--timeout", "30", "--poll", "0.2")
  /** @param {string[]} words what follows "pr-tree", run from the main checkout */
  const runAsOrchestrator = (...words) => {
    const outcome = repo.runPrTree("", ...words)
    mustPass(outcome)
    return outcome.output
  }
  const leafRow = 'tr[data-followed-leaf="4.1"]'

  await expectPageToShow("#live-text", /^Live · read /)
  await expectPageToShow(`${leafRow} .node-status`, "Ready to launch")
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    "Pick the wave2 free slots4.1 · Planning typesLaunch these leaves",
  ])

  // The orchestrator reads its queue, a wave to offer, then waits for what comes next.
  assert.match(runAsOrchestrator("next", "NC-1499"), /\n1\. offer-wave: /)
  // The developer launches the proposed pick, the leaf 4.1: the leaf 4.2 needs it.
  const waitingForThePick = startWaiting()
  const waveCard = '#queue [data-queue="pick-wave"]'
  assert.equal(
    await page.locator(`${waveCard} [data-wave-leaf="4.1"]`).isChecked(),
    true,
  )
  await assertButtonsReactToPointer(page, "body")
  await page.locator(`${waveCard} [data-hand-over="wave"]`).click()
  // The pick shows as sent until the orchestrator has launched it.
  const waveWaitingNote = "#queue [data-wave-waiting]"
  await expectPageToShow(
    waveWaitingNote,
    "Wave sent: the orchestrator launches 4.1.",
  )

  // The wait ends on the pick; the orchestrator runs what it says, and nothing else.
  const waitEndedOnPick = await waitingForThePick
  assert.equal(waitEndedOnPick.exitCode, 0, waitEndedOnPick.errorOutput)
  assert.match(
    waitEndedOnPick.output,
    /^What waits for the orchestrator on NC-1499, in the order to do it:\n1\. launch: the developer picked the leaf 4\.1 to launch, and a slot is free\n {3}Do: pr-tree launch 4\.1 --story NC-1499; start the agent on the brief the command prints; pr-tree inbox done NC-1499 \S+\n$/,
  )
  const launchCommands = listCommandsOfItem(waitEndedOnPick.output, "launch")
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
  await page
    .locator(waveWaitingNote)
    .waitFor({ state: "detached", timeout: 10_000 })

  // The leaf's agent does its steps, opens its draft pull request, and asks two questions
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
  const folderBesideRepo = path.dirname(repo.root)
  for (const step of ["simplify", "review"]) {
    repo.write(path.join(folderBesideRepo, `${step}.json`), {
      step,
      target: {
        base: repo.git("", "rev-parse", "origin/feature/NC-1520"),
        head: leafCommit,
      },
      findings: [],
    })
    runAsAgent("findings", step, path.join(folderBesideRepo, `${step}.json`))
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
  fs.writeFileSync(path.join(folderBesideRepo, IMAGE_FILE), ONE_PIXEL_PNG)
  runAsAgent("capture", "question", path.join(folderBesideRepo, IMAGE_FILE))
  repo.write(path.join(folderBesideRepo, "report.json"), {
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
        title: QUESTION_TITLE,
        text: QUESTION_TEXT,
        options: ["At 24:00", "At 23:59"],
        recommended: 0,
        images: [{ label: IMAGE_LABEL, file: IMAGE_FILE }],
        excerpts: [
          { label: EXCERPT_LABEL, text: EXCERPT_TEXT },
          { label: TRIAL_LABEL, text: TRIAL_TEXT, option: 1 },
        ],
        links: [LINK],
      },
      {
        id: "q2",
        text: SECOND_QUESTION_TEXT,
        options: ["Inclusive", "Exclusive"],
        excerpts: [{ label: EXCERPT_LABEL, text: EXCERPT_TEXT }],
      },
    ],
    lockfileChanges: [],
    sharedFilesTouched: [],
    filesTouched: ["services/frontend/src/planning.ts"],
    unsettledChoices: [],
    briefProblems: [],
  })
  runAsAgent("report", path.join(folderBesideRepo, "report.json"))

  // The orchestrator is told the report waits for its check, and checks it.
  const waitEndedOnReport = await startWaiting()
  const [checkCommand] = listCommandsOfItem(
    waitEndedOnReport.output,
    "check-report",
  )
  assert.deepEqual(checkCommand, ["check", "4.1", "--story", "NC-1499"])
  repo.write(path.join(folderBesideRepo, "check.json"), {
    head: leafCommit,
    riskyDiffsRead: [],
    drawingDepartures: "none",
  })
  runAsOrchestrator(
    ...checkCommand,
    "--file",
    path.join(folderBesideRepo, "check.json"),
  )

  // The questions are the developer's move: one card of the queue names them, the first
  // by its title, and opens the view where they are answered one at a time.
  await expectPageToShow(`${leafRow} .node-status`, "Question for you")
  const answerCard = '#queue [data-queue="answer"]'
  assert.equal(
    await page.locator(answerCard).textContent(),
    `4.1 · Planning types2 questions · holds 1 leafAnswer the 21${QUESTION_TITLE}2${SECOND_QUESTION_TEXT}`,
  )
  const waitingForTheAnswers = startWaiting()
  // The leaf's panel offers to answer too.
  await page.locator(`${leafRow} .node-pick`).click()
  await page.locator("#follow-panel [data-answer-questions]").waitFor()
  await assertButtonsReactToPointer(page, "body")
  await page.locator(`${answerCard} [data-answer-questions]`).click()
  await expectPageToShow("#questions-view .question-text", QUESTION_TEXT)
  assert.equal(await page.locator("#questions-veil").isVisible(), true)
  // Under the question, what the agent shows: the image comes from the server, at an
  // address a tab of its own can open; the text is read as written; the link leaves.
  const evidence = page.locator("#questions-view .question-evidence")
  const image = evidence.locator(".evidence-image img")
  await page.waitForFunction(
    () =>
      /** @type {HTMLImageElement | null} */ (
        document.querySelector("#questions-view .evidence-image img")
      )?.naturalWidth === 1,
  )
  const linkToImage = evidence.locator(".evidence-image a")
  const imageAddress = /** @type {string} */ (
    await linkToImage.getAttribute("href")
  )
  assert.equal(
    imageAddress.split("?t=")[0],
    `/api/plans/NC-1499/captures/4.1/questions/${IMAGE_FILE}`,
  )
  const imageAsATabGetsIt = await page.request.get(
    new URL(imageAddress, page.url()).href,
  )
  assert.deepEqual(
    [
      await evidence.locator("h3").textContent(),
      await image.getAttribute("alt"),
      await evidence.locator(".evidence-image figcaption").textContent(),
      await linkToImage.getAttribute("target"),
      imageAsATabGetsIt.status(),
      imageAsATabGetsIt.headers()["content-type"],
      (await imageAsATabGetsIt.body()).equals(ONE_PIXEL_PNG),
      await evidence.locator(".evidence-excerpt").allTextContents(),
      await evidence
        .locator(".evidence-links a")
        .evaluateAll((links) =>
          links.map((link) => [
            link.textContent,
            link.getAttribute("href"),
            link.getAttribute("target"),
            link.getAttribute("rel"),
          ]),
        ),
    ],
    [
      "What the agent shows you",
      IMAGE_LABEL,
      IMAGE_LABEL,
      "_blank",
      200,
      "image/png",
      true,
      [`${EXCERPT_LABEL}${EXCERPT_TEXT}`],
      [[`${LINK.label} ↗`, LINK.url, "_blank", "noopener"]],
    ],
  )
  // The radio is visually hidden: its card is what takes the click.
  const options = page.locator("#questions-view .answer-choice")
  // What the agent's trial of an option gave is in that option's card.
  assert.deepEqual(
    [
      await options.locator(".evidence-excerpt").count(),
      await options
        .filter({ hasText: "At 23:59" })
        .locator(".evidence-excerpt")
        .textContent(),
      await page.locator("#questions-view .evidence-trials-note").textContent(),
    ],
    [
      1,
      `${TRIAL_LABEL}${TRIAL_TEXT}`,
      "What an option shows is a trial of the agent on its branch: what that choice would give, not delivered code.",
    ],
  )
  await options.filter({ hasText: "At 24:00" }).click()
  assert.equal(
    await page
      .locator("#questions-view")
      .getByRole("radio", { name: "At 24:00 Recommended by the agent" })
      .isChecked(),
    true,
  )
  await page
    .locator("#questions-view .answer-words textarea")
    .fill(ANSWER_WORDS)
  await expectPageToShow('[data-hand-over="answers:4.1"]', "Send 1 answer of 2")
  await assertButtonsReactToPointer(page, "#questions-view")
  await page.locator('[data-move-to-question="next"]').click()
  await expectPageToShow("#questions-view .question-text", SECOND_QUESTION_TEXT)
  await options.filter({ hasText: "Exclusive" }).click()
  await expectPageToShow('[data-hand-over="answers:4.1"]', "Send the 2 answers")
  // Both answers go in one hand-over: the view closes on a leaf with nothing to answer.
  await page.locator('[data-hand-over="answers:4.1"]').click()
  // "Answer sent" lasts only until the server's next state, which says the answer.
  await expectPageToShow(
    `#follow-panel [data-question="${QUESTION_ID}"]`,
    `${QUESTION_TEXT} Your answer: « At 24:00 — ${ANSWER_WORDS} ». The orchestrator applies it.`,
  )
  await expectPageToShow(
    `#follow-panel [data-question="${SECOND_QUESTION_ID}"]`,
    `${SECOND_QUESTION_TEXT} Your answer: « Exclusive ». The orchestrator applies it.`,
  )
  assert.deepEqual(
    [
      await page.locator("#questions-view").isVisible(),
      await page.locator(answerCard).count(),
    ],
    [false, 0],
  )

  // The wait ends on the two answers; the orchestrator acts on each: they ask for no
  // change.
  const waitEndedOnAnswers = await waitingForTheAnswers
  assert.equal(waitEndedOnAnswers.exitCode, 0, waitEndedOnAnswers.errorOutput)
  const applyPlaceholder =
    "--how <commit|no-change|new-leaf|designer-asked|brief-note|asked-back>"
  assert.equal(
    waitEndedOnAnswers.output,
    `What waits for the orchestrator on NC-1499, in the order to do it:
1. apply-answer: the developer answered the question ${QUESTION_ID} « ${QUESTION_TEXT} »: « At 24:00 — ${ANSWER_WORDS} »
   Do: act on the answer, then: pr-tree question apply NC-1499 ${QUESTION_ID} ${applyPlaceholder}
2. apply-answer: the developer answered the question ${SECOND_QUESTION_ID} « ${SECOND_QUESTION_TEXT} »: « Exclusive »
   Do: act on the answer, then: pr-tree question apply NC-1499 ${SECOND_QUESTION_ID} ${applyPlaceholder}
`,
  )
  const applyCommands = [
    ...waitEndedOnAnswers.output.matchAll(/pr-tree (question apply .+)/g),
  ].map(([, words]) => words.split(" "))
  assert.deepEqual(
    applyCommands.map((applyCommand) =>
      runAsOrchestrator(...replaceHowPlaceholder(applyCommand, "no-change")),
    ),
    [QUESTION_ID, SECOND_QUESTION_ID].map(
      (questionId) =>
        `The answer to the question ${questionId} is applied: it asks for no change.\n`,
    ),
  )

  // Nothing of the questions waits any more: the pull request is the developer's to review.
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
  // The panel of a leaf to review offers to ask for changes.
  await page
    .locator("#follow-panel .changes-request textarea")
    .fill("Rename the type.")
  await assertButtonsReactToPointer(page, "body")
  assert.equal(
    runAsOrchestrator("next", "NC-1499"),
    "Nothing waits for the orchestrator on NC-1499. Run pr-tree wait NC-1499 to be told when something does.\n",
  )
  await assertLoadedOnce()
  assert.deepEqual(scriptErrors, [])
})
