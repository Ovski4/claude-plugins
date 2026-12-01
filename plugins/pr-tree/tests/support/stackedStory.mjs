// @ts-check
// A story of three leaves in a row, each of its own sub-task, so that they share the
// story's feature branch: the leaf 2, the leaf 3 stacked on it (NC-1435 of the real
// session) and the leaf 4 that needs the leaf 3. With the facts of leaves whose agents
// did everything by the book.
import { buildPrFacts, buildReadyEvent } from "./githubFixtures.mjs"
import {
  buildFactsOfNc1435,
  NC_1435_LAUNCH,
  NC_1435_LEAF,
} from "./leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./planFixtures.mjs"

export const FEATURE_BRANCH = "feature/NC-1499"
export const LEAF_2_BRANCH = "NC-1434-seed-serial-selection"
export const LEAF_3_BRANCH = "NC-1435-history-leftovers"
export const LEAF_4_BRANCH = "NC-1436-seed-report"

const LEAF_2 = buildLeaf({
  id: "2",
  slug: "seed-serial-selection",
  title: "Seed serial selection",
  ticket: "NC-1434",
  kind: "logic",
  package: "e2e",
  lane: "seed:clean",
  owns: [{ path: "e2e/src/seed/serialSelection.ts", change: "create" }],
  needs: [],
  estimateLines: 180,
  specs: undefined,
  smokeRun: undefined,
})
const LEAF_4 = buildLeaf({
  ...LEAF_2,
  id: "4",
  slug: "seed-report",
  title: "Seed report",
  ticket: "NC-1436",
  owns: [{ path: "e2e/src/seed/report.ts", change: "create" }],
  needs: ["3"],
})

/**
 * @param {Partial<import("../../scripts/lib/plan.mjs").Plan>} [changes]
 * @param {Partial<import("../../scripts/lib/plan.mjs").Leaf>} [changesOfLeaf3]
 */
export const buildStackedPlan = (changes = {}, changesOfLeaf3 = {}) =>
  buildPlan({
    leaves: [LEAF_2, { ...NC_1435_LEAF, ...changesOfLeaf3 }, LEAF_4],
    ...changes,
  })

/** A pull request the developer reviewed: opened as a draft, then marked ready. */
export const MARKED_READY = {
  isDraft: false,
  events: [buildReadyEvent("2026-11-27T10:00:00Z")],
}

/**
 * The facts of the leaf 2, 3 or 4, whose agent reported: those of NC-1435, on the
 * leaf's own branch.
 * @param {"2" | "3" | "4"} leafId
 * @param {Parameters<typeof buildPrFacts>[0] | null} [pullRequest] what differs from a
 *   draft into the branch the leaf is launched from; null for a leaf without one
 * @param {Partial<import("../../scripts/lib/leafFacts.mjs").LeafFacts>} [changes]
 * @returns {import("../../scripts/lib/leafFacts.mjs").LeafFacts}
 */
export function buildFactsOfReportedLeaf(
  leafId,
  pullRequest = {},
  changes = {},
) {
  const base = leafId === "3" ? LEAF_2_BRANCH : FEATURE_BRANCH
  return buildFactsOfNc1435({
    launches: [
      {
        ...NC_1435_LAUNCH,
        leaf: leafId,
        branch: { 2: LEAF_2_BRANCH, 3: LEAF_3_BRANCH, 4: LEAF_4_BRANCH }[
          leafId
        ],
        base,
      },
    ],
    pr:
      pullRequest &&
      buildPrFacts({ number: 2100 + Number(leafId), base, ...pullRequest }),
    ...changes,
  })
}
