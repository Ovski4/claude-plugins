// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { countLeafLines, findSizeZone } from "../scripts/lib/countLeafLines.mjs"

test("a leaf's size is its added lines, without the excluded files and the binary ones", () => {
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
    countLeafLines(changedFiles, [
      "**/*.css",
      "pnpm-lock.yaml",
      "**/?.config.json",
      "services/frontend/b+c.txt",
    ]),
    {
      count: 169,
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
      ["generated/**"],
    ),
    {
      count: 5,
      excludedPaths: ["generated/api.ts", "generated/v2/types/api.ts"],
    },
  )
  assert.deepEqual(countLeafLines(changedFiles, []), {
    count: 1183,
    excludedPaths: [],
  })
})

test("a size is within the target, between the target and the limit, or over the limit", () => {
  const planSettings = { lineTarget: 300, lineLimit: 400 }
  assert.equal(findSizeZone(300, planSettings), "within-target")
  assert.equal(findSizeZone(301, planSettings), "over-target")
  assert.equal(findSizeZone(400, planSettings), "over-target")
  assert.equal(findSizeZone(401, planSettings), "over-limit")
})
