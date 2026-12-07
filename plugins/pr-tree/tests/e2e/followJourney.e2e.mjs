// @ts-check
// End to end, the acceptance of the Follow view: the real server runs on a story planned
// and approved with the real commands, GitHub is played by the stand-in for `gh`, and a
// developer watches the page in Firefox. Each change on GitHub must show by itself: the
// page is loaded once. Run with `npm run e2e`.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildCheckRun,
  buildPullRequestNode,
  buildReadyEvent,
  writeGithubAnswers,
} from "../support/githubFixtures.mjs"
import { LEAF_BRANCH } from "../support/launchedLeaf.mjs"
import {
  createRepoWithLeafReadyForItsPullRequest,
  PULL_REQUEST_BODY,
} from "../support/reportedLeaf.mjs"
import { openFollowViewInBrowser } from "./followPage.mjs"

const LAST_PUSHED_AT = "2026-11-26T09:40:00Z"
const MARKED_READY_AT = "2026-11-26T14:28:02Z"
// The card that offers to launch the leaf 4.1, around its count of free slots.
const WAVE_OF_4_1 = "Pick the wave"
const LAUNCH_OF_4_1 = "4.1 · Planning typesLaunch these leaves"

test("the page follows a leaf from its agent's last steps to its merge: PR opened, CI cancelled, marked ready, CI failed, merged; then GitHub unreachable and the server stopped", async (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  // The page opens on the Follow view; the agent has every step before its PR done.
  const { page, server, scriptErrors, expectPageToShow, assertLoadedOnce } =
    await openFollowViewInBrowser(testContext, repo)
  const leafRow = 'tr[data-followed-leaf="4.2"]'
  /**
   * @param {object} changes what differs from the draft the agent opened
   * @param {string | null} [lastPushedAt] when GitHub says its branch last received a
   *   push; null when it does not say
   */
  const changePullRequest = (changes, lastPushedAt = null) =>
    writeGithubAnswers(repo, {
      pullRequests: {
        [LEAF_BRANCH]: [
          buildPullRequestNode({
            number: 2105,
            base: "feature/NC-1520",
            body: PULL_REQUEST_BODY,
            headCommit: repo.git("", "rev-parse", LEAF_BRANCH),
            ...changes,
          }),
        ],
      },
      ...(lastPushedAt !== null && {
        activity: {
          [LEAF_BRANCH]: [{ activity_type: "push", timestamp: lastPushedAt }],
        },
      }),
    })

  /** The open PRs listed under the developer's queue, each as its card's text. */
  const listPullRequestsWaitingOnOthers = () =>
    page
      .locator("#queue-waiting-on-others .pull-request-waiting")
      .allTextContents()

  await expectPageToShow("#live-text", /^Live · read /)
  await expectPageToShow(
    `${leafRow} .node-status`,
    "Running: Draft PR and self-review",
  )
  assert.equal(
    await page.locator("#follow-summary").textContent(),
    "1 of 2 agents at work · Merged PRs: 0 of 2",
  )
  // The leaf 4.1 needs no other leaf: the developer is offered to launch it beside.
  assert.equal(await page.title(), "(1) PR tree — NC-1499")
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    `${WAVE_OF_4_1}1 free slot${LAUNCH_OF_4_1}`,
  ])

  // The agent opens its draft PR and reports: the review is the developer's move.
  openPullRequestAndReport()
  await expectPageToShow(`${leafRow} .node-status`, "To review")
  assert.equal(await page.title(), "(2) PR tree — NC-1499")
  assert.equal(
    await page.locator(`${leafRow} a`).getAttribute("href"),
    "https://github.com/example-org/navixis/pull/2105",
  )
  // Its agent no longer works: both slots are free.
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    `${WAVE_OF_4_1}2 free slots${LAUNCH_OF_4_1}`,
    "Review4.2 · Compact day timeline#2105 · 2 lines",
  ])
  assert.deepEqual(await listPullRequestsWaitingOnOthers(), [])
  await page.locator('#queue [data-queue="review"]').click()
  await expectPageToShow(
    '#follow-panel li[data-step="pr"] .proof-line',
    "Proof by GitHub · #2105 draft, into feature/NC-1520 · self-reviews: 1 · threads resolved: 0, open: 0",
  )

  // A check of the PR is cancelled: shown as cancelled, not as failed, in the panel left open.
  changePullRequest({
    checks: [
      buildCheckRun("lint", "SUCCESS"),
      buildCheckRun("storybook", "CANCELLED"),
    ],
  })
  await expectPageToShow(
    '#follow-panel li[data-step="ci"] .step-state',
    "cancelled, to run again",
  )
  assert.equal(
    await page
      .locator('#follow-panel li[data-step="ci"] .proof-line')
      .textContent(),
    "Proof by GitHub · cancelled: storybook (nothing failed: to run again) · passed: 1, skipped: 0",
  )
  assert.equal(
    await page.locator(`${leafRow} .node-status`).textContent(),
    "To review",
  )

  // The checks run again and pass; the developer marks the PR ready: it counts as reviewed.
  // The branch received its last push before that: what was reviewed is what is there.
  changePullRequest(
    { isDraft: false, events: [buildReadyEvent(MARKED_READY_AT)] },
    LAST_PUSHED_AT,
  )
  await expectPageToShow(`${leafRow} .node-status`, "Reviewed")
  assert.match(
    (await page
      .locator('#follow-panel li[data-step="developer-review"] .proof-line')
      .textContent()) ?? "",
    /^Proof by GitHub · marked ready [^·]+$/,
  )
  assert.equal(await page.title(), "(1) PR tree — NC-1499")
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    `${WAVE_OF_4_1}2 free slots${LAUNCH_OF_4_1}`,
  ])
  // Its merge waits for the leaf 4.1 it needs: it stays in the section, greyed, out of
  // the count, and says so.
  assert.deepEqual(await listPullRequestsWaitingOnOthers(), [
    "Waits for a merge4.2 · Compact day timeline#2105 · waits for 4.1 to be merged",
  ])

  // A check of its last commit fails: whatever the leaf 4.1, the developer is to ask for
  // changes, and the card says it is not to merge.
  changePullRequest(
    {
      isDraft: false,
      events: [buildReadyEvent(MARKED_READY_AT)],
      checks: [buildCheckRun("lint", "FAILURE")],
    },
    LAST_PUSHED_AT,
  )
  await expectPageToShow(`${leafRow} .node-status`, "Reviewed · CI failed")
  assert.equal(await page.title(), "(2) PR tree — NC-1499")
  assert.deepEqual(await page.locator("#queue .queue-item").allTextContents(), [
    `${WAVE_OF_4_1}2 free slots${LAUNCH_OF_4_1}`,
    "CI failed4.2 · Compact day timeline#2105 · 2 linesits CI failed on its last commit: it cannot be merged as it is, ask for changes",
  ])
  assert.deepEqual(await listPullRequestsWaitingOnOthers(), [])

  // The PR is merged.
  changePullRequest({
    isDraft: false,
    state: "MERGED",
    mergedAt: "2026-11-26T15:00:00Z",
    events: [buildReadyEvent(MARKED_READY_AT)],
  })
  await expectPageToShow(`${leafRow} .node-status`, "Merged")
  assert.equal(
    await page.locator("#follow-summary").textContent(),
    "0 of 2 agents at work · Merged PRs: 1 of 2",
  )
  assert.equal(
    await page
      .locator('#follow-panel li[data-step="merged"] .step-state')
      .textContent(),
    "done",
  )
  assert.deepEqual(await listPullRequestsWaitingOnOthers(), [])

  // GitHub stops answering: the page says so and keeps what was read before.
  writeGithubAnswers(repo, { failure: "gh: HTTP 502: Bad Gateway" })
  await expectPageToShow(
    "#follow-banner",
    /^GitHub could not be read \(gh: HTTP 502: Bad Gateway\)\. What is shown of the PRs was read .*; next try .*\.$/,
  )
  await expectPageToShow("#live-text", /^GitHub unreadable · read /)
  assert.equal(
    await page.locator(`${leafRow} .node-status`).textContent(),
    "Merged",
  )

  // The server is stopped: the page says it lost it, and keeps the last state.
  await server.stop()
  await expectPageToShow("#live-text", "Disconnected · trying again")
  assert.equal(
    await page.locator(`${leafRow} .node-status`).textContent(),
    "Merged",
  )
  await assertLoadedOnce()
  assert.deepEqual(scriptErrors, [])
})
