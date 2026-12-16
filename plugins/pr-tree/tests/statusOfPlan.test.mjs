// @ts-check
// `pr-tree status` on a whole plan, run as a real process: the feature branch with its
// own checklist, and the drift Git shows.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import {
  buildPullRequestNode,
  readGithubCalls,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import {
  createRepoWithLaunchedLeaf,
  LEAF_BASE,
  LEAF_BRANCH,
} from "./support/launchedLeaf.mjs"

test("status shows the feature branch's checklist and the drift Git shows of a leaf", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext, {
    settings: { steps: { code: { forbiddenTrailers: ["Co-Authored-By"] } } },
  })
  // The orchestrator pushed the feature branch; the agent committed a file the plan
  // gives to no leaf, with a trailer the repo forbids.
  repo.git("", "update-ref", `refs/remotes/origin/${LEAF_BASE}`, LEAF_BASE)
  repo.write(
    path.join(worktree, "services/frontend/src/extra.ts"),
    "export {}\n",
  )
  repo.commitAll(
    worktree,
    "feat(frontend): extra | NC-1520\n\nWhy.\n\nCo-Authored-By: A Model <model@example.com>",
  )
  writeGithubAnswers(repo, {
    pullRequests: {
      [LEAF_BRANCH]: [buildPullRequestNode({ number: 2105, base: LEAF_BASE })],
      [LEAF_BASE]: [
        buildPullRequestNode({ number: 2140, base: "main", isDraft: false }),
      ],
    },
  })

  const { exitCode, output } = repo.runPrTree("", "status", "NC-1499")
  assert.equal(exitCode, 0)
  const lines = output.split("\n")
  assert.deepEqual(lines.slice(1, 12), [
    "2 leaves: 0 merged, 1 with an agent at work, 0 waiting for you; 1 of 2 slot(s) taken; 3 drift(s) from the plan",
    "",
    "Your move, in this order:",
    "  1. pick the leaves to launch, 1 at most: 4.1",
    "",
    "Feature branch feature/NC-1520 (NC-1520): 2 leaves",
    "  [x] 1. Feature branch pushed (branch): done, observed by git",
    "  [ ] 2. Its leaves are merged (leaves-merged): waiting, observed by github; 0 / 2",
    "  [x] 3. PR to the main branch (pr): done, observed by github; #2140 ready, into main",
    "  [x] 4. PR checks (ci): done, observed by github; 2 passed, 1 skipped",
    "  [ ] 5. Merged (merged): waiting, observed by github",
  ])
  assert.deepEqual(
    lines.filter((line) => line.startsWith("  Drift, ")),
    [
      "  Drift, file-outside-plan: it changed 1 file(s) the plan gives to no leaf: services/frontend/src/extra.ts",
      "  Drift, step-out-of-order: pr is done while an earlier step is not: setup, captures-before, code, checks, smoke, simplify, review",
      '  Drift, commit-format: 1 commit(s) carry a forbidden trailer (Co-Authored-By): "feat(frontend): extra | NC-1520"',
    ],
  )
  // One call for the leaf's branch and the feature branch, then the last push of the
  // one pull request that is ready, then the review threads of the leaf's open one.
  assert.deepEqual(readGithubCalls(repo), [
    "api graphql",
    "api repos/{owner}/{repo}/activity?ref=feature%2FNC-1520&per_page=10",
    "api graphql",
  ])

  // The slots come from the preferences as they are now, not from the plan.
  repo.write(".pr-tree/local/preferences.json", { agentsAtATime: 4 })
  assert.match(
    repo.runPrTree("", "status", "NC-1499").output.split("\n")[1],
    /; 1 of 4 slot\(s\) taken;/,
  )
})

test("a leaf's size comes from the remote branch when the local one is gone, else from its PR on GitHub", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext)
  repo.git("", "update-ref", `refs/remotes/origin/${LEAF_BASE}`, LEAF_BASE)
  repo.write(
    path.join(worktree, "services/frontend/src/day.ts"),
    "export const day = 1\nexport const night = 0\n",
  )
  repo.commitAll(worktree, "feat(frontend): day | NC-1520")
  repo.git("", "update-ref", `refs/remotes/origin/${LEAF_BRANCH}`, LEAF_BRANCH)
  repo.git("", "worktree", "remove", "--force", worktree)
  repo.git("", "branch", "-D", LEAF_BRANCH)
  writeGithubAnswers(repo, {
    pullRequests: {
      [LEAF_BRANCH]: [
        buildPullRequestNode({ number: 2105, base: LEAF_BASE, additions: 9 }),
      ],
    },
  })
  /** @returns {{ count: number | null, countedOn: string | null }} */
  const readLinesOfLeaf = () => {
    const state = JSON.parse(
      repo.runPrTree("", "status", "NC-1499", "--json").output,
    )
    const { count, countedOn } = state.groups
      .flatMap((/** @type {any} */ group) => group.leaves)
      .find((/** @type {any} */ leaf) => leaf.id === "4.2").lines
    return { count, countedOn }
  }
  assert.deepEqual(readLinesOfLeaf(), { count: 2, countedOn: "branch" })

  // A remote branch deleted once merged leaves the count to GitHub.
  repo.git("", "update-ref", "-d", `refs/remotes/origin/${LEAF_BRANCH}`)
  assert.deepEqual(readLinesOfLeaf(), { count: 9, countedOn: "pr" })
})
