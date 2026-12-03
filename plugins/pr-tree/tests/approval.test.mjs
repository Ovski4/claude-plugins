// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildApproval,
  findApprovalState,
  hashPlan,
} from "../scripts/lib/approval.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

test("the hash of a plan changes with what the plan says, not with its approval nor the order of its fields", () => {
  const plan = buildPlan()
  const hash = hashPlan(plan)
  assert.match(hash, /^[0-9a-f]{64}$/)
  assert.equal(hashPlan({ ...plan, approval: undefined }), hash)
  const { story, ...planWithoutStory } = plan
  assert.equal(
    hashPlan({
      ...planWithoutStory,
      story: { title: story.title, key: story.key },
      leaves: plan.leaves.map((leaf) => ({ ...leaf, stackedOn: undefined })),
    }),
    hash,
  )
  assert.notEqual(
    hashPlan({ ...plan, leaves: [plan.leaves[0], buildLeaf({ wave: 3 })] }),
    hash,
  )
  assert.notEqual(
    hashPlan({ ...plan, leaves: [plan.leaves[1], plan.leaves[0]] }),
    hash,
  )
})

test("an approval stands only for the plan it was given for", () => {
  const draft = buildPlan({ approval: undefined })
  assert.equal(findApprovalState(draft), "never-approved")
  const approval = buildApproval({
    plan: draft,
    via: "chat",
    authorization: "For this plan only, I authorize the agents to commit.",
    today: "2026-12-01",
    gitCommit: "34ee98aa6",
    specsSources: [
      {
        file: "sources/specs/editor-modes.md",
        sha256: "d5a5",
        .../** @type {{ approvedOn: string }} */ ({ approvedOn: "2026-11-26" }),
      },
    ],
  })
  assert.deepEqual(approval, {
    at: "2026-12-01",
    hash: hashPlan(draft),
    via: "chat",
    authorization: "For this plan only, I authorize the agents to commit.",
    fingerprint: {
      gitCommit: "34ee98aa6",
      jira: [],
      specs: [{ file: "sources/specs/editor-modes.md", sha256: "d5a5" }],
    },
  })
  const approved = { ...draft, approval }
  assert.equal(findApprovalState(approved), "approved")
  assert.equal(
    findApprovalState({
      ...approved,
      settings: { ...approved.settings, agentsPerWave: 3 },
    }),
    "changed-since-approval",
  )
})
