// @ts-check
// pr-tree snapshot run as a process: the page it writes, and what the page receives.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { buildLeaf } from "./support/planFixtures.mjs"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"

test("snapshot writes the plan as it was last rendered in one page, with each leaf's brief and the rules it breaks", (testContext) => {
  const { repo, planFolder, plan, writePlan, runPlan, readText } =
    createRepoWithFilledPlan(testContext)
  assert.deepEqual(repo.runPrTree("", "snapshot", "NC-1499"), {
    exitCode: 2,
    output: "",
    errorOutput:
      "plan.json was never rendered: run pr-tree plan render NC-1499 first, so that the page shows the plan as it is.\n",
  })
  runPlan("render", "NC-1499")
  assert.deepEqual(repo.runPrTree("", "snapshot", "NC-1499"), {
    exitCode: 0,
    output: `The plan of NC-1499 is drawn in ${planFolder}/snapshot.html: open it in a browser. The page is not live: after a change of the plan, render it and run pr-tree snapshot NC-1499 again.\n`,
    errorOutput: "",
  })
  /** @returns {import("../scripts/lib/planPageData.mjs").PlanPageData} */
  const readPageData = () =>
    JSON.parse(
      /** @type {string} */ (
        readText("snapshot.html").match(
          /<script type="application\/json" id="page-data">\s*(.*?)\s*<\/script>/s,
        )?.[1]
      ),
    )
  /** @returns {import("../scripts/lib/planPage.mjs").PageData} */
  const readWholePageData = () => /** @type {any} */ (readPageData())
  const pageData = readPageData()
  // The page holds the state as it is when the command runs, and is not live.
  const { follow } = readWholePageData()
  assert.deepEqual(
    [
      follow.token,
      follow.mainBranch,
      follow.state?.counts,
      follow.steps.length,
      follow.integrationSteps.map((step) => step.id),
    ],
    [
      null,
      "main",
      { leaves: 2, merged: 0, cancelled: 0, running: 0, yours: 0 },
      14,
      ["branch", "leaves-merged", "pr", "ci", "merged"],
    ],
  )
  assert.deepEqual(
    {
      story: pageData.story,
      approval: pageData.approval,
      fingerprint: pageData.fingerprint,
      targetBranches: pageData.targetBranches,
      leafIds: pageData.leaves.map((leaf) => leaf.id),
      planProblems: pageData.planProblems,
      ruleGroups: pageData.ruleGroups,
    },
    {
      story: { key: "NC-1499", title: "FLOW regulation editor: planning mode" },
      approval: { state: "never-approved", at: null, change: null },
      fingerprint: {
        gitCommit: null,
        specs: [
          { file: "sources/specs/editor-modes.md", approvedOn: "2026-11-26" },
        ],
      },
      targetBranches: [
        {
          branch: "feature/NC-1520",
          reason: "sub-task-with-several-leaves",
          ticket: "NC-1520",
          leafIds: ["4.1", "4.2"],
        },
      ],
      leafIds: ["4.1", "4.2"],
      planProblems: [],
      ruleGroups: [
        {
          group: "leaves",
          ruleIds: ["L1", "L2", "L3", "L4", "L5", "L6", "O1"],
          brokenRuleIds: [],
        },
        { group: "files", ruleIds: ["F1", "F2", "F3"], brokenRuleIds: [] },
        {
          group: "order",
          ruleIds: ["N1", "N2", "N3", "S1", "X1"],
          brokenRuleIds: [],
        },
        { group: "settings", ruleIds: ["P1", "T1", "Q1"], brokenRuleIds: [] },
        { group: "locks", ruleIds: ["K1", "K2"], brokenRuleIds: [] },
      ],
    },
  )
  assert.match(
    pageData.leaves[1].brief,
    /^You write ONE leaf of the story NC-1499 /,
  )

  // A brief edited by hand since the render is said so, until the plan is rendered again.
  fs.appendFileSync(path.join(planFolder, "briefs/4.2.md"), "Skip the tests.\n")
  repo.runPrTree("", "snapshot", "NC-1499")
  assert.deepEqual(
    readPageData().leaves.map((leaf) => leaf.planState.state),
    ["ready", "brief-edited"],
  )
  // The brief of a launched leaf is what its agent received: no render writes it again,
  // so it is not held against the plan.
  const launchesFile = path.join(planFolder, "launches.jsonl")
  fs.writeFileSync(
    launchesFile,
    `${JSON.stringify({
      leaf: "4.2",
      at: "2026-11-26T09:12:00.000Z",
      slot: 1,
      briefHash: "9c1e",
      kind: "first-run",
      branch: "NC-1520-day-timeline",
      worktree: path.join(repo.root, "worktree-never-made"),
      base: "main",
    })}\n`,
  )
  repo.runPrTree("", "snapshot", "NC-1499")
  assert.equal(readPageData().leaves[1].planState.state, "ready")
  fs.rmSync(launchesFile)
  runPlan("render", "NC-1499")
  repo.runPrTree("", "snapshot", "NC-1499")
  assert.deepEqual(
    readPageData().leaves.map((leaf) => leaf.planState.state),
    ["ready", "ready"],
  )
  // Briefs written before their hashes were kept cannot be told apart.
  fs.rmSync(path.join(planFolder, "brief-hashes.json"))
  fs.appendFileSync(path.join(planFolder, "briefs/4.2.md"), "Skip the tests.\n")
  repo.runPrTree("", "snapshot", "NC-1499")
  assert.equal(readPageData().leaves[1].planState.state, "ready")

  // A plan that breaks rules is drawn too: the page is where the developer sees them.
  writePlan({
    ...plan,
    settings: { ...plan.settings, tool: "codex" },
    leaves: [
      plan.leaves[0],
      buildLeaf({ estimateLines: 500, lane: "Day view" }),
    ],
  })
  assert.match(
    repo.runPrTree("", "snapshot", "NC-1499").errorOutput,
    /^plan\.json changed since it was last rendered: /,
  )
  runPlan("render", "NC-1499")
  // A leaf whose brief is not written yet is drawn without one.
  fs.rmSync(path.join(planFolder, "briefs/4.1.md"))
  assert.equal(repo.runPrTree("", "snapshot", "NC-1499").exitCode, 0)
  const pageDataOfBrokenPlan = readPageData()
  assert.equal(pageDataOfBrokenPlan.leaves[0].brief, "")
  assert.deepEqual(
    [
      pageDataOfBrokenPlan.leaves[1].problems.map((problem) => problem.rule),
      pageDataOfBrokenPlan.leaves[1].warnings.map((warning) => warning.rule),
      pageDataOfBrokenPlan.planProblems.map((problem) => problem.rule),
      pageDataOfBrokenPlan.ruleGroups.map((group) => group.brokenRuleIds),
    ],
    [["L3"], ["lane-with-one-leaf"], ["T1"], [["L3"], [], [], ["T1"], []]],
  )
})
