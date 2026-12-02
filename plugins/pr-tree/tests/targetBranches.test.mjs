// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildLeafBranchName,
  findTargetBranches,
  findTargetBranchOfEachLeaf,
} from "../scripts/lib/targetBranches.mjs"
import { buildSettings } from "./support/leafFactsFixtures.mjs"

const settings = buildSettings()
const STORY = { key: "NC-1499" }
const BY_SUB_TASK = { targets: /** @type {const} */ ("sub-task") }

/**
 * @param {[id: string, ticket: string][]} leaves
 * @param {{ targets?: "story" | "sub-task" }} [planSettings]
 */
const findTargets = (leaves, planSettings = BY_SUB_TASK) =>
  findTargetBranches(
    {
      story: STORY,
      settings: planSettings,
      leaves: leaves.map(([id, ticket]) => ({ id, ticket })),
    },
    settings,
  )

test("by default, every leaf goes to the story's branch, whatever its ticket; a leaf alone goes to main", () => {
  assert.deepEqual(
    findTargets(
      [
        ["1", "NC-1499"],
        ["4.1", "NC-1520"],
        ["4.2", "NC-1520"],
      ],
      {},
    ),
    [
      {
        branch: "feature/NC-1499",
        reason: "story",
        ticket: "NC-1499",
        leafIds: ["1", "4.1", "4.2"],
      },
    ],
  )
  assert.deepEqual(findTargets([["1", "NC-1520"]], { targets: "story" }), [
    { branch: "main", reason: "main", ticket: null, leafIds: ["1"] },
  ])
})

test("by sub-task, a sub-task with several leaves gets its feature branch; a leaf alone on its ticket goes to main", () => {
  const targetBranches = findTargets([
    ["1", "NC-1499"],
    ["4.1", "NC-1520"],
    ["2", "NC-1512"],
    ["4.2", "NC-1520"],
    ["5.1", "NC-1521"],
    ["5.2", "NC-1521"],
  ])
  assert.deepEqual(targetBranches, [
    {
      branch: "feature/NC-1520",
      reason: "sub-task-with-several-leaves",
      ticket: "NC-1520",
      leafIds: ["4.1", "4.2"],
    },
    {
      branch: "feature/NC-1521",
      reason: "sub-task-with-several-leaves",
      ticket: "NC-1521",
      leafIds: ["5.1", "5.2"],
    },
    { branch: "main", reason: "main", ticket: null, leafIds: ["1", "2"] },
  ])
  assert.equal(
    findTargetBranchOfEachLeaf(targetBranches)["4.2"].branch,
    "feature/NC-1520",
  )
  assert.equal(findTargetBranchOfEachLeaf(targetBranches)["2"].branch, "main")
})

test("when every sub-task has a single leaf, all the leaves go to one branch of the story", () => {
  assert.deepEqual(
    findTargets([
      ["1", "NC-1434"],
      ["2", "NC-1435"],
      ["3", "NC-1499"],
    ]),
    [
      {
        branch: "feature/NC-1499",
        reason: "story-branch",
        ticket: "NC-1499",
        leafIds: ["1", "2", "3"],
      },
    ],
  )
})

test("leaves that would be alone on a feature branch go to main: the story's own, and a single sub-task leaf", () => {
  assert.deepEqual(
    findTargets([
      ["1", "NC-1499"],
      ["2", "NC-1499"],
    ]),
    [{ branch: "main", reason: "main", ticket: null, leafIds: ["1", "2"] }],
  )
  assert.deepEqual(findTargets([["1", "NC-1520"]]), [
    { branch: "main", reason: "main", ticket: null, leafIds: ["1"] },
  ])
  assert.deepEqual(findTargets([]), [])
})

test("branch names follow the repo's patterns", () => {
  const repoSettings = buildSettings({
    mainBranch: "develop",
    branchPatterns: { feature: "feat/<ticket>", leaf: "<ticket>/<slug>" },
  })
  assert.equal(
    buildLeafBranchName(
      { ticket: "NC-1520", slug: "day-header" },
      STORY,
      settings,
    ),
    "NC-1520-day-header",
  )
  assert.equal(
    buildLeafBranchName(
      { ticket: "NC-1520", slug: "day-header" },
      STORY,
      repoSettings,
    ),
    "NC-1520/day-header",
  )
  assert.deepEqual(
    findTargetBranches(
      {
        story: STORY,
        settings: BY_SUB_TASK,
        leaves: [
          { id: "1", ticket: "NC-1520" },
          { id: "2", ticket: "NC-1520" },
          { id: "3", ticket: "NC-1499" },
        ],
      },
      repoSettings,
    ).map((targetBranch) => targetBranch.branch),
    ["feat/NC-1520", "develop"],
  )
})

test("<story> names a branch after the story, whatever the leaf's ticket", () => {
  const storySettings = buildSettings({
    branchPatterns: { feature: "<story>/<ticket>", leaf: "<story>-<slug>" },
  })
  assert.equal(
    buildLeafBranchName(
      { ticket: "NC-1520", slug: "day-header" },
      STORY,
      storySettings,
    ),
    "NC-1499-day-header",
  )
  assert.deepEqual(
    findTargetBranches(
      {
        story: STORY,
        settings: BY_SUB_TASK,
        leaves: [
          { id: "1", ticket: "NC-1520" },
          { id: "2", ticket: "NC-1520" },
        ],
      },
      storySettings,
    ).map((targetBranch) => targetBranch.branch),
    ["NC-1499/NC-1520"],
  )
})
