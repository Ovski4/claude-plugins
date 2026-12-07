// @ts-check
// `pr-tree status` with what GitHub says of the leaves' pull requests, run as a real
// process against the stand-in for `gh`.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildCheckRun,
  buildReadyEvent,
  readGithubCalls,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import {
  createRepoWithLaunchedLeaf,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"

/** @param {string} output what `status` printed */
const keepLinesAboutGithub = (output) =>
  output
    .split("\n")
    .filter((line) => / by github|^GitHub /.test(line))
    .map((line) => line.trim())

test("status shows the pull request of a launched leaf, its checks and whose move it is, and asks GitHub once per poll time", (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext)
  openPullRequestOfLaunchedLeaf(repo, {
    body: "![week](https://example.com/week.png)",
    checks: [
      buildCheckRun("lint", "SUCCESS"),
      buildCheckRun("storybook", "CANCELLED"),
    ],
  })
  assert.deepEqual(
    keepLinesAboutGithub(repo.runPrTree("", "status", "NC-1499").output),
    [
      // The feature branch of the two leaves has no pull request to the main branch.
      "[ ] 2. Its leaves are merged (leaves-merged): waiting, observed by github; 0 / 2",
      "[ ] 3. PR to the main branch (pr): waiting, observed by github",
      "[ ] 4. PR checks (ci): waiting, observed by github",
      "[ ] 5. Merged (merged): waiting, observed by github",
      // The leaf 4.1 is not launched: GitHub is not asked about it.
      "[ ] 8. Draft PR and self-review (pr): waiting, observed by github",
      "[ ] 11. PR checks (ci): waiting, observed by github",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github",
      "[ ] 14. Merged (merged): waiting, observed by github",
      "[x] 8. Draft PR and self-review (pr): done, observed by github; #2105 draft, into feature/NC-1520; 1 self-review(s), 0 thread(s) resolved, 0 open",
      "[x] 9. Captures in the PR (captures-pr): done, observed by github; 1 image(s) in the PR's description",
      "[~] 11. PR checks (ci): cancelled, observed by github; cancelled: storybook (nothing failed: to run again); 1 passed, 0 skipped",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github; the PR is a draft",
      "[ ] 14. Merged (merged): waiting, observed by github; waits for the leaves 4.1; not merged",
    ],
  )

  // The developer marks it ready: within the poll time, status shows what it last read.
  openPullRequestOfLaunchedLeaf(repo, {
    isDraft: false,
    events: [buildReadyEvent("2026-11-26T14:28:02Z")],
  })
  const { state } = JSON.parse(
    repo.runPrTree("", "status", "NC-1499", "--json").output,
  ).groups[0].leaves[1].steps[12]
  assert.equal(state, "waiting")
  // The pull requests, then the review threads of the open one, each asked once.
  assert.deepEqual(readGithubCalls(repo), ["api graphql", "api graphql"])
})

test("status says so when GitHub cannot be read, and keeps what it read before", (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext, {
    // Every status asks GitHub again.
    settings: { github: { pollSeconds: 0 } },
  })
  writeGithubAnswers(repo, { failure: "gh: HTTP 502: Bad Gateway" })
  const neverRead = keepLinesAboutGithub(
    repo.runPrTree("", "status", "NC-1499").output,
  )
  assert.match(
    neverRead.at(-1) ?? "",
    /^GitHub could not be read: gh: HTTP 502: Bad Gateway\. Nothing is known of the pull requests; next try \d{4}-\d\d-\d\dT[\d:.]+Z\.$/,
  )

  openPullRequestOfLaunchedLeaf(repo)
  assert.equal(
    keepLinesAboutGithub(repo.runPrTree("", "status", "NC-1499").output).some(
      (line) => line.startsWith("GitHub "),
    ),
    false,
  )
  writeGithubAnswers(repo, { failure: "gh: HTTP 502: Bad Gateway" })
  const readBefore = keepLinesAboutGithub(
    repo.runPrTree("", "status", "NC-1499").output,
  )
  assert.equal(
    readBefore[8],
    "[x] 8. Draft PR and self-review (pr): done, observed by github; #2105 draft, into feature/NC-1520; 1 self-review(s), 0 thread(s) resolved, 0 open",
  )
  assert.match(
    readBefore.at(-1) ?? "",
    /^GitHub could not be read: gh: HTTP 502: Bad Gateway\. What is shown of the pull requests was read \d{4}-\d\d-\d\dT[\d:.]+Z; next try /,
  )
})
