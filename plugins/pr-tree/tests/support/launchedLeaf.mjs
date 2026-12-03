// @ts-check
// A temporary repo in the state an agent finds it in: settings, an approved plan, and
// the leaf 4.2 launched on the branch NC-1520-day-timeline, in its own worktree.
import path from "node:path"
import { locateLeafFolder, locatePlanFolder } from "../../scripts/lib/plan.mjs"
import { buildPlan } from "./planFixtures.mjs"
import { buildPullRequestNode, writeGithubAnswers } from "./githubFixtures.mjs"
import { createTemporaryRepo } from "./temporaryRepo.mjs"

export const LEAF_BRANCH = "NC-1520-day-timeline"
export const LEAF_BASE = "feature/NC-1520"

/**
 * The agent of the leaf 4.2 opened its draft pull request: GitHub has it from now on.
 * @param {import("./temporaryRepo.mjs").TemporaryRepo} repo
 * @param {Parameters<typeof buildPullRequestNode>[0]} [changes] what differs from a
 *   draft into the leaf's target branch, reviewed by its author, its checks green, at
 *   the last commit of the leaf's branch
 */
export const openPullRequestOfLaunchedLeaf = (repo, changes = {}) =>
  writeGithubAnswers(repo, {
    pullRequests: {
      [LEAF_BRANCH]: [
        buildPullRequestNode({
          number: 2105,
          base: LEAF_BASE,
          headCommit: repo.git("", "rev-parse", LEAF_BRANCH),
          ...changes,
        }),
      ],
    },
  })

/**
 * Does by hand what launching the leaf 4.2 does: its target branch, its own branch in a
 * worktree beside the repo, and its line in the register of launches.
 * @param {import("./temporaryRepo.mjs").TemporaryRepo} repo
 * @param {string} planFolder
 * @returns {string} the leaf's worktree
 */
export function launchLeafInItsWorktree(repo, planFolder) {
  repo.git("", "branch", LEAF_BASE)
  const worktree = path.join(path.dirname(repo.root), "NC-1499-day-timeline")
  repo.git(
    "",
    "worktree",
    "add",
    "--quiet",
    worktree,
    "-b",
    LEAF_BRANCH,
    LEAF_BASE,
  )
  repo.write(
    path.join(planFolder, "launches.jsonl"),
    `${JSON.stringify({
      leaf: "4.2",
      at: "2026-11-26T09:12:00.000Z",
      slot: 1,
      briefHash: "9c1e",
      kind: "first-run",
      branch: LEAF_BRANCH,
      worktree,
      base: LEAF_BASE,
    })}\n`,
  )
  return worktree
}

/**
 * @param {import("node:test").TestContext} testContext
 * @param {object} [options]
 * @param {object} [options.settings] fields that replace those of the default settings
 * @param {import("../../scripts/lib/plan.mjs").Plan} [options.plan]
 */
export function createRepoWithLaunchedLeaf(
  testContext,
  { settings = {}, plan = buildPlan() } = {},
) {
  const repo = createTemporaryRepo(testContext)
  repo.write(
    "services/frontend/src/dayTimeline.tsx",
    "export const hours = 24\n",
  )
  repo.write("services/frontend/src/week.css", ".week {}\n")
  repo.write(".pr-tree/settings.json", {
    lineCap: { excluded: ["**/*.css"] },
    packages: {
      frontend: {
        path: "services/frontend",
        setup: ["echo installed > setup.log"],
        checks: ["test ! -f services/frontend/src/broken.ts"],
      },
    },
    ...settings,
  })
  repo.commitAll("", "chore: the repo before the story")
  const planFolder = locatePlanFolder(repo.root, plan.story.key)
  repo.write(path.join(planFolder, "plan.json"), plan)
  return {
    repo,
    worktree: launchLeafInItsWorktree(repo, planFolder),
    planFolder,
    leafFolder: locateLeafFolder(planFolder, "4.2"),
  }
}
