// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { listStepsOfLeaf } from "../scripts/lib/stepCatalog.mjs"

/** @param {import("../scripts/lib/stepCatalog.mjs").StepDefinition[]} steps */
const idsOf = (steps) => steps.map((step) => step.id)

test("a leaf goes through its steps in order, the captures only when it has a screen, the smoke run only when its plan gives the command", () => {
  assert.deepEqual(idsOf(listStepsOfLeaf({ kind: "ui" }, {})), [
    "setup",
    "captures-before",
    "code",
    "checks",
    "simplify",
    "review",
    "pr",
    "captures-pr",
    "report",
    "ci",
    "orchestrator-check",
    "developer-review",
    "merged",
  ])
  assert.deepEqual(
    idsOf(
      listStepsOfLeaf({ kind: "logic", smokeRun: "pnpm seed:clean" }, {}),
    ).slice(1, 5),
    ["code", "checks", "smoke", "simplify"],
  )
  for (const leafKind of /** @type {const} */ (["logic", "contract"]))
    assert.deepEqual(idsOf(listStepsOfLeaf({ kind: leafKind }, {})), [
      "setup",
      "code",
      "checks",
      "simplify",
      "review",
      "pr",
      "report",
      "ci",
      "orchestrator-check",
      "developer-review",
      "merged",
    ])
})

test("a repo turns a step off and renames another, in one language or both", () => {
  const steps = listStepsOfLeaf(
    { kind: "logic" },
    {
      simplify: { enabled: false },
      review: { enabled: true, label: { fr: "Relecture" } },
      checks: { label: { en: "Tests and lint", fr: "Tests et lint" } },
    },
  )
  assert.equal(idsOf(steps).includes("simplify"), false)
  assert.deepEqual(steps.find((step) => step.id === "review")?.label, {
    en: "Code review",
    fr: "Relecture",
  })
  assert.deepEqual(steps.find((step) => step.id === "checks")?.label, {
    en: "Tests and lint",
    fr: "Tests et lint",
  })
  assert.deepEqual(steps.find((step) => step.id === "setup")?.label, {
    en: "Worktree setup",
    fr: "Préparation du worktree",
  })
})
