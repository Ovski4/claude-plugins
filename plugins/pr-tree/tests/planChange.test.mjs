// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  describePlanChange,
  doesApprovalCoverLeaf,
  findPlanChange,
  isPlanChangeEmpty,
  listLeafIdsOfPlanChange,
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
        stackedOn: "9.1",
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
          { field: "stackedOn", after: "9.1" },
          { field: "lane", before: secondLeaf.lane },
        ],
      },
    ],
    changedOutsideLeaves: ["settings", "developerDecisions"],
  })
  assert.equal(isPlanChangeEmpty(change), false)
  assert.deepEqual(listLeafIdsOfPlanChange(change), [
    "9.1",
    secondLeaf.id,
    firstLeaf.id,
  ])
  assert.deepEqual(describePlanChange(change), [
    "leaves added: 9.1",
    `leaves changed: ${secondLeaf.id} (estimateLines, stackedOn, lane)`,
    `leaves removed: ${firstLeaf.id}`,
    "changed beside the leaves: settings, developerDecisions",
  ])
})

test("the approval covers every leaf of the plan as approved, and, once the plan changed, the leaves the change does not touch", () => {
  const approvedPlan = buildPlan()
  const [firstLeaf, secondLeaf] = approvedPlan.leaves
  /**
   * @param {import("../scripts/lib/plan.mjs").Plan} plan
   * @param {import("../scripts/lib/plan.mjs").Plan | null} [planKeptAtApproval]
   * @returns {boolean[]} whether the approval covers each leaf of the plan
   */
  const coverEachLeaf = (plan, planKeptAtApproval = approvedPlan) =>
    plan.leaves.map((leaf) =>
      doesApprovalCoverLeaf({
        plan,
        approvedPlan: planKeptAtApproval,
        leafId: leaf.id,
      }),
    )
  const withSecondLeafChanged = {
    ...approvedPlan,
    leaves: [
      firstLeaf,
      { ...secondLeaf, estimateLines: 240 },
      buildLeaf({ id: "9.1" }),
    ],
  }
  assert.deepEqual(
    [
      coverEachLeaf(approvedPlan),
      coverEachLeaf({ ...approvedPlan, approval: undefined }),
      // The leaf changed and the leaf added wait for the approval of the change.
      coverEachLeaf(withSecondLeafChanged),
      // Without the copy kept at the approval, nothing tells which leaf changed.
      coverEachLeaf(withSecondLeafChanged, null),
      // Every brief is built from the plan's settings: none is as it was approved.
      coverEachLeaf({
        ...approvedPlan,
        settings: { ...approvedPlan.settings, lineTarget: 250 },
      }),
      // What the developer decided beside the leaves changes no leaf.
      coverEachLeaf({ ...approvedPlan, developerDecisions: ["No animation."] }),
    ],
    [
      [true, true],
      [false, false],
      [true, false, false],
      [false, false, false],
      [false, false],
      [true, true],
    ],
  )
})
