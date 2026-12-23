// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  countLeafLines,
  describeWeightedLines,
  findSizeZone,
} from "../scripts/lib/countLeafLines.mjs"

test("a leaf's size is its added lines, without the excluded files and the binary ones, each file's lines multiplied by its weight", () => {
  /** @type {import("../scripts/lib/gitFacts.mjs").ChangedFile[]} */
  const changedFiles = [
    {
      path: "services/frontend/src/dayTimeline.tsx",
      change: "modified",
      addedLines: 120,
    },
    {
      path: "services/frontend/src/dayTimeline.test.tsx",
      change: "added",
      addedLines: 42,
    },
    {
      path: "services/frontend/src/dayTimeline.module.css",
      change: "added",
      addedLines: 80,
    },
    { path: "week.css", change: "modified", addedLines: 3 },
    { path: "pnpm-lock.yaml", change: "modified", addedLines: 900 },
    {
      path: "services/frontend/pnpm-lock.yaml",
      change: "modified",
      addedLines: 7,
    },
    {
      path: "services/frontend/public/day.png",
      change: "added",
      addedLines: null,
    },
    {
      path: "services/frontend/a.config.json",
      change: "added",
      addedLines: 30,
    },
    { path: "services/frontend/b+c.txt", change: "added", addedLines: 1 },
    { path: "services/frontend/old.ts", change: "deleted", addedLines: 0 },
  ]
  assert.deepEqual(
    countLeafLines(changedFiles, {
      excluded: [
        "**/*.css",
        "pnpm-lock.yaml",
        "**/?.config.json",
        "services/frontend/b+c.txt",
      ],
      weights: [
        { glob: "**/*.test.*", weight: 0.5 },
        { glob: "**/*.css", weight: 0.5 },
      ],
    }),
    {
      count: 148,
      rawCount: 169,
      weightedShares: [{ weight: 0.5, rawLines: 42 }],
      excludedPaths: [
        "services/frontend/src/dayTimeline.module.css",
        "week.css",
        "pnpm-lock.yaml",
        "services/frontend/a.config.json",
        "services/frontend/b+c.txt",
      ],
    },
  )
  // "**" at the end of a glob takes every depth of the folder.
  assert.deepEqual(
    countLeafLines(
      [
        { path: "generated/api.ts", change: "modified", addedLines: 10 },
        { path: "generated/v2/types/api.ts", change: "added", addedLines: 20 },
        { path: "src/generated.ts", change: "added", addedLines: 5 },
      ],
      { excluded: ["generated/**"], weights: [] },
    ),
    {
      count: 5,
      rawCount: 5,
      weightedShares: [],
      excludedPaths: ["generated/api.ts", "generated/v2/types/api.ts"],
    },
  )
  assert.deepEqual(
    countLeafLines(changedFiles, { excluded: [], weights: [] }),
    {
      count: 1183,
      rawCount: 1183,
      weightedShares: [],
      excludedPaths: [],
    },
  )
})

test("the first weight whose glob matches a file decides, and the weighted total is rounded", () => {
  /** @type {import("../scripts/lib/gitFacts.mjs").ChangedFile[]} */
  const changedFiles = [
    { path: "src/day.ts", change: "modified", addedLines: 100 },
    { path: "src/day.test.ts", change: "added", addedLines: 3 },
    { path: "tests/support/fakeGh.mjs", change: "added", addedLines: 40 },
    { path: "tests/fixtures/day.stories.tsx", change: "added", addedLines: 10 },
  ]
  const { count, rawCount, weightedShares } = countLeafLines(changedFiles, {
    excluded: [],
    weights: [
      { glob: "**/*.stories.*", weight: 1 },
      { glob: "**/*.test.*", weight: 0.5 },
      { glob: "tests/support/**", weight: 0 },
      { glob: "**/tests/**", weight: 0.5 },
    ],
  })
  assert.deepEqual(
    { count, rawCount, weightedShares },
    {
      count: 112,
      rawCount: 153,
      weightedShares: [
        { weight: 0.5, rawLines: 3 },
        { weight: 0, rawLines: 40 },
      ],
    },
  )
  assert.equal(
    describeWeightedLines({ count, rawCount, weightedShares }),
    "112 weighted lines (153 raw, of which 3 at weight 0.5, 40 at weight 0)",
  )
  assert.equal(
    describeWeightedLines({ count: 12, rawCount: 12, weightedShares: [] }),
    "12 lines",
  )
})

test("a size is within the target, between the target and the limit, or over the limit", () => {
  const planSettings = { lineTarget: 300, lineLimit: 400 }
  assert.equal(findSizeZone(300, planSettings), "within-target")
  assert.equal(findSizeZone(301, planSettings), "over-target")
  assert.equal(findSizeZone(400, planSettings), "over-target")
  assert.equal(findSizeZone(401, planSettings), "over-limit")
})
