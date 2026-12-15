// @ts-check
// The acceptance of the plan commands on the breakdown of a real story
// (tests/fixtures/week-planning): the plan renders, each rule is seen to block it, and
// its approval writes plan.md.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { PLAN_RULES } from "../scripts/lib/planRules/ruleCatalog.mjs"
import {
  changeLeaf,
  createRepoWithWeekPlanningStory,
} from "./support/weekPlanningStory.mjs"

/** @typedef {import("../scripts/lib/plan.mjs").Plan} Plan */

const AUTHORIZATION =
  "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves."

/**
 * One way to break each rule a plan is checked against before anything is launched,
 * from the plan that holds them all.
 * @type {Record<string, (plan: Plan) => Plan>}
 */
const WAYS_TO_BREAK_A_RULE = {
  L1: (plan) => changeLeaf(plan, "2.3", () => ({ slug: "Week Profiles" })),
  L2: (plan) => changeLeaf(plan, "2.3", () => ({ package: "backend" })),
  L3: (plan) => changeLeaf(plan, "5.2", () => ({ estimateLines: 450 })),
  L4: (plan) =>
    changeLeaf(plan, "5.1", (leaf) => ({
      specs: leaf.specs && { ...leaf.specs, components: ["MonthGrid"] },
    })),
  L5: (plan) => changeLeaf(plan, "2.3", () => ({ tests: [] })),
  L6: (plan) => changeLeaf(plan, "5.3", () => ({ smokeRun: "ls {anyFile}" })),
  O1: (plan) => changeLeaf(plan, "2.3", () => ({ writtenBy: "orchestrator" })),
  F1: (plan) =>
    changeLeaf(plan, "2.3", (leaf) => ({ owns: [...leaf.owns, leaf.owns[0]] })),
  // The leaf 6.1 does not need the leaf 5.1, which modifies the same file.
  F2: (plan) =>
    changeLeaf(plan, "6.1", (leaf) => ({
      owns: [
        ...leaf.owns,
        {
          path: "services/frontend/src/components/dayTimeline/dayTimeline.tsx",
          change: "modify",
        },
      ],
    })),
  F3: (plan) =>
    changeLeaf(plan, "5.1", (leaf) => ({
      owns: [
        ...leaf.owns,
        { path: "services/frontend/src/hourAxis.tsx", change: "modify" },
      ],
    })),
  N1: (plan) => changeLeaf(plan, "2.3", () => ({ needs: ["2.2", "9.9"] })),
  N2: (plan) => changeLeaf(plan, "4.1", () => ({ needs: [] })),
  N3: (plan) => changeLeaf(plan, "6.2", () => ({ wave: 8 })),
  S1: (plan) => changeLeaf(plan, "5.3", () => ({ stackedOn: "4.1" })),
  X1: (plan) => changeLeaf(plan, "5.2", () => ({ uses: ["staging-database"] })),
  P1: (plan) => ({ ...plan, settings: { ...plan.settings, lineLimit: 200 } }),
  T1: (plan) => ({ ...plan, settings: { ...plan.settings, tool: "codex" } }),
  Q1: (plan) => ({
    ...plan,
    questions: plan.questions.map(
      ({ answer: _answer, ...question }) => question,
    ),
  }),
  // The developer decided the leaf 2.4: a change of it without their correction.
  K1: (plan) => changeLeaf(plan, "2.4", () => ({ estimateLines: 121 })),
}

test("the breakdown of a real story renders, and each rule broken in turn holds its approval back", (testContext) => {
  const {
    storyKey: story,
    plan,
    writePlan,
    run,
  } = createRepoWithWeekPlanningStory(testContext)
  const rendered = run("plan", "render", story)
  assert.equal(rendered.exitCode, 0)
  assert.match(
    rendered.output,
    /^The plan of NC-1499 holds every rule: 9 leaf or leaves, 9 brief\(s\) written in /,
  )

  // A launched leaf is locked by another command than the plan's: its rule is seen below.
  assert.deepEqual(
    [...Object.keys(WAYS_TO_BREAK_A_RULE), "K2"].sort(),
    PLAN_RULES.map((rule) => rule.id).sort(),
  )
  for (const [rule, breakRule] of Object.entries(WAYS_TO_BREAK_A_RULE)) {
    writePlan(breakRule(plan))
    const { exitCode, errorOutput } = run("plan", "render", story)
    assert.equal(exitCode, 3, `breaking ${rule} must hold the plan back`)
    // The rule is the only one broken: the plan is held back by it, and by no other.
    assert.deepEqual(
      [...errorOutput.matchAll(/^- (\w+)[ :]/gm)].map(([, ruleId]) => ruleId),
      [rule],
      errorOutput,
    )
    const refusal = run(
      "plan",
      "approve",
      story,
      "--authorization",
      AUTHORIZATION,
    )
    assert.equal(
      refusal.exitCode,
      3,
      `a plan that breaks ${rule} is not approved`,
    )
  }
  writePlan(plan)
  assert.equal(run("plan", "render", story).exitCode, 0)
})

test("the approval of the real story's plan writes plan.md, and a launched leaf keeps what it promised", (testContext) => {
  const {
    repo,
    storyKey: story,
    planFolder,
    run,
    readPlan,
    readText,
    writePlan,
  } = createRepoWithWeekPlanningStory(testContext)
  // Written while the number of agents at a time was a setting of the plan: the field
  // is read by nothing, and the plan is rendered and approved as any other.
  const planWithAgentsPerWave = readPlan()
  writePlan({
    ...planWithAgentsPerWave,
    settings: { ...planWithAgentsPerWave.settings, agentsPerWave: 2 },
  })
  assert.equal(run("plan", "render", story).exitCode, 0)
  assert.equal(
    run("plan", "approve", story, "--authorization", AUTHORIZATION).exitCode,
    0,
  )
  const planSummary = readText("plan.md")
  for (const leaf of readPlan().leaves)
    assert.ok(
      planSummary.includes(leaf.title),
      `plan.md names the leaf ${leaf.id}`,
    )
  assert.ok(planSummary.includes(AUTHORIZATION))
  for (const branch of [
    "feature/NC-1518",
    "feature/NC-1520",
    "feature/NC-1521",
  ])
    assert.ok(planSummary.includes(branch), `plan.md names ${branch}`)
  assert.ok(readText("briefs/5.2.md").includes(AUTHORIZATION))

  // An agent was started on the leaf 5.1: its slug names its branch, and stays.
  repo.write(
    path.join(planFolder, "launches.jsonl"),
    `${JSON.stringify({
      leaf: "5.1",
      at: "2026-11-26T09:12:00.000Z",
      slot: 1,
      briefHash: "9c1e",
      kind: "first-run",
      branch: "NC-1520-compact-day-timeline",
      worktree: path.join(
        path.dirname(repo.root),
        "NC-1499-compact-day-timeline",
      ),
      base: "feature/NC-1520",
    })}\n`,
  )
  writePlan(changeLeaf(readPlan(), "5.1", () => ({ slug: "compact-timeline" })))
  const { exitCode, errorOutput } = run("plan", "render", story)
  assert.equal(exitCode, 3)
  assert.match(errorOutput, /^- K2 \(5\.1\): /m)
})
