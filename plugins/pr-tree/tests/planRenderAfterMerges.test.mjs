// @ts-check
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { readPlanRender } from "../scripts/lib/planRender.mjs"
import {
  createRepoWithLaunchedLeaf,
  LEAF_BASE,
  LEAF_BRANCH,
} from "./support/launchedLeaf.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

test("a leaf added once another is merged may write the merged leaf's files, and finds the file it created on the target branch", (testContext) => {
  const plan = buildPlan()
  const { repo, worktree, planFolder } = createRepoWithLaunchedLeaf(
    testContext,
    { plan },
  )
  repo.write(
    path.join(worktree, "services/frontend/src/dayTimeline.test.tsx"),
    "test\n",
  )
  repo.commitAll(worktree, "feat(frontend): day timeline | NC-1520")
  // The leaf added afterwards: it needs no leaf, and modifies the two files of 4.2.
  repo.write(path.join(planFolder, "plan.json"), {
    ...plan,
    leaves: [
      ...plan.leaves,
      buildLeaf({
        id: "4.4",
        slug: "day-timeline-fix",
        needs: [],
        owns: [
          { path: "services/frontend/src/dayTimeline.tsx", change: "modify" },
          {
            path: "services/frontend/src/dayTimeline.test.tsx",
            change: "modify",
          },
        ],
      }),
    ],
  })
  const listFileProblemsOfRender = () => {
    repo.runPrTree("", "plan", "render", plan.story.key)
    return (readPlanRender(planFolder)?.problems ?? [])
      .filter(({ rule }) => rule === "F2" || rule === "F3")
      .map(({ rule, subject }) => `${rule} ${path.basename(subject)}`)
  }
  assert.deepEqual(listFileProblemsOfRender(), [
    "F2 dayTimeline.tsx",
    "F2 dayTimeline.test.tsx",
    "F3 dayTimeline.test.tsx",
  ])

  // The pull request of 4.2 is merged: its commit is on the target branch as the
  // remote has it, and GitHub's last answer says so.
  repo.git(
    "",
    "update-ref",
    `refs/remotes/origin/${LEAF_BASE}`,
    repo.git("", "rev-parse", LEAF_BRANCH),
  )
  repo.write(path.join(planFolder, "github.json"), {
    readAt: "2026-11-26T10:00:00.000Z",
    error: null,
    failureCount: 0,
    retryAt: null,
    prOfBranch: { [LEAF_BRANCH]: { state: "merged" } },
  })
  assert.deepEqual(listFileProblemsOfRender(), [])
})
