// @ts-check
// What a page that listens to a story receives from the server: the state at once, each
// change, a heartbeat, and the reason when the state cannot be computed.
import assert from "node:assert/strict"
import { test } from "node:test"
import { readGithubCalls } from "./support/githubFixtures.mjs"
import {
  createRepoWithLaunchedLeaf,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import { readStatusOutcome } from "../scripts/server/stateOfStory.mjs"
import { startServerOfRepo } from "./support/runningServer.mjs"

/**
 * @param {import("../scripts/lib/computeState.mjs").State} state
 * @returns {string | undefined} the state of the step "pr" of the leaf 4.2
 */
const findPrStepOfLaunchedLeaf = (state) =>
  state.groups[0].leaves[1].steps.find((step) => step.id === "pr")?.state

test("a listening page receives the state, then each change within one refresh, and heartbeats", async (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext, {
    // Every refresh asks GitHub again.
    settings: { github: { pollSeconds: 0 } },
  })
  const server = await startServerOfRepo(testContext, repo, {
    refreshMs: 150,
    heartbeatMs: 100,
  })
  // Nobody listens: GitHub is left alone.
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.deepEqual(readGithubCalls(repo), [])

  const page = server.listenToEvents("NC-1499")
  assert.equal(
    findPrStepOfLaunchedLeaf(await page.readNextEvent("state")),
    "waiting",
  )
  assert.deepEqual(await page.readNextEvent("heartbeat"), {})

  // The agent opens its pull request: the page is told without asking.
  openPullRequestOfLaunchedLeaf(repo)
  assert.equal(
    findPrStepOfLaunchedLeaf(await page.readNextEvent("state")),
    "done",
  )

  // A second page receives what was last computed at once.
  const secondPage = server.listenToEvents("NC-1499")
  assert.equal(
    findPrStepOfLaunchedLeaf(await secondPage.readNextEvent("state")),
    "done",
  )

  // The plan is refused: both pages are told why; once it is back, they have the state.
  repo.write(".pr-tree/local/plans/NC-1499/plan.json", "{")
  for (const listeningPage of [page, secondPage])
    assert.match(
      (await listeningPage.readNextEvent("problem")).problem,
      /plan\.json/,
    )
  repo.write(".pr-tree/local/plans/NC-1499/plan.json", buildPlan())
  assert.equal(
    findPrStepOfLaunchedLeaf(await page.readNextEvent("state")),
    "done",
  )

  // Both pages leave: GitHub is no longer asked.
  page.leave()
  secondPage.leave()
  await new Promise((resolve) => setTimeout(resolve, 300))
  const callCountOnceLeft = readGithubCalls(repo).length
  await new Promise((resolve) => setTimeout(resolve, 400))
  assert.equal(readGithubCalls(repo).length, callCountOnceLeft)

  // A page that comes back is not shown what was computed while nobody listened: it
  // receives the state as it is, here the reason it cannot be computed.
  repo.write(".pr-tree/local/plans/NC-1499/plan.json", "{")
  await server.ask("/api/plans/NC-1499/state")
  const pageBack = server.listenToEvents("NC-1499")
  assert.match((await pageBack.readNextEvent("problem")).problem, /plan\.json/)
  pageBack.leave()
})

test("a state that did not change is not sent again", async (testContext) => {
  // With the default settings, GitHub's answer is reused for a minute.
  const { repo } = createRepoWithLaunchedLeaf(testContext)
  const server = await startServerOfRepo(testContext, repo, {
    refreshMs: 100,
    heartbeatMs: 100,
    reuseMs: 0,
  })
  // Two pages come together: one computation serves both.
  const page = server.listenToEvents("NC-1499")
  const pageBeside = server.listenToEvents("NC-1499")
  await page.readNextEvent("state")
  await pageBeside.readNextEvent("state")
  pageBeside.leave()
  // The state is computed again, twice, and is the same.
  await server.ask("/api/plans/NC-1499/state")
  await server.ask("/api/plans/NC-1499/state")
  await page.readNextEvent("heartbeat")
  assert.equal(
    page.namesOfEventsRead.filter((eventName) => eventName === "state").length,
    1,
  )
  page.leave()
})

test("a page listening to a story is sent the state that holds what the inbox was just given, without waiting for the next refresh", async (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext)
  const server = await startServerOfRepo(testContext, repo, {
    // No refresh during the test: only the write starts a computation.
    refreshMs: 600_000,
    heartbeatMs: 600_000,
  })
  const page = server.listenToEvents("NC-1499")
  assert.equal(
    (await page.readNextEvent("state")).waitingInInbox.isPlanChangeWaiting,
    false,
  )
  const { status, body } = await server.ask("/api/plans/NC-1499/inbox", {
    method: "POST",
    sent: JSON.stringify({ type: "plan-correction", words: "Fewer leaves." }),
  })
  assert.equal(status, 201)
  const stateAfterWrite = await page.readNextEvent("state")
  assert.deepEqual(
    [
      stateAfterWrite.waitingInInbox.isPlanChangeWaiting,
      stateAfterWrite.generatedAt >= JSON.parse(body).at,
    ],
    [true, true],
  )
  page.leave()
})

test("what the status command gave is a state, or the reason there is none", () => {
  assert.deepEqual(
    [
      readStatusOutcome(null, '{"groups":[]}', ""),
      readStatusOutcome(null, "Warning: not a state", ""),
      readStatusOutcome(new Error("exit 2"), "", "plan.json is refused\n"),
      readStatusOutcome(new Error("spawn ENOMEM"), "", ""),
    ],
    [
      { state: { groups: [] } },
      { problem: "pr-tree status printed something else than a state." },
      { problem: "plan.json is refused" },
      { problem: "pr-tree status failed: spawn ENOMEM" },
    ],
  )
})
