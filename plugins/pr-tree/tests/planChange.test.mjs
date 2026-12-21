// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  describePlanChange,
  findPlanChange,
  isPlanChangeEmpty,
} from "../scripts/lib/planChange.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

test("the change since the approved plan names the leaves added, removed and changed with their fields, and what changed beside the leaves", () => {
  const approvedPlan = buildPlan()
  const [firstLeaf, secondLeaf] = approvedPlan.leaves
  // The same plan, its keys in another order and its approval stamped: no change.
  const sameChange = findPlanChange(approvedPlan, {
    ...approvedPlan,
    leaves: [{ ...firstLeaf, id: firstLeaf.id }, secondLeaf],
    approval: undefined,
  })
  assert.equal(isPlanChangeEmpty(sameChange), true)
  assert.deepEqual(describePlanChange(sameChange), [])

  const { lane: _laneTheLeafLost, ...secondLeafWithoutLane } = secondLeaf
  const change = findPlanChange(approvedPlan, {
    ...approvedPlan,
    settings: { ...approvedPlan.settings, lineTarget: 250 },
    developerDecisions: ["No animation."],
    leaves: [
      /** @type {import("../scripts/lib/plan.mjs").Leaf} */ ({
        ...secondLeafWithoutLane,
        estimateLines: 240,
      }),
      buildLeaf({ id: "9.1", title: "Week header" }),
    ],
  })
  assert.deepEqual(change, {
    addedLeafIds: ["9.1"],
    removedLeafIds: [firstLeaf.id],
    changedLeaves: [
      {
        leaf: secondLeaf.id,
        fields: [
          {
            field: "estimateLines",
            before: secondLeaf.estimateLines,
            after: 240,
          },
          { field: "lane", before: secondLeaf.lane },
        ],
      },
    ],
    changedOutsideLeaves: ["settings", "developerDecisions"],
  })
  assert.equal(isPlanChangeEmpty(change), false)
  assert.deepEqual(describePlanChange(change), [
    "leaves added: 9.1",
    `leaves changed: ${secondLeaf.id} (estimateLines, lane)`,
    `leaves removed: ${firstLeaf.id}`,
    "changed beside the leaves: settings, developerDecisions",
  ])
})
