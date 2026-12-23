// @ts-check
// pr-tree plan render and plan approve run as processes, on a plan the orchestrator
// filled after plan init.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import { createRepoToPlan } from "./support/repoToPlan.mjs"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"

const AUTHORIZATION =
  "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves."
const APPROVE_USAGE =
  'pr-tree plan approve <story> (--authorization "<the developer\'s own words>" | --change "<their own words approving the change of a plan approved before>" | --inbox <the id of their approval in the inbox>)'

test("plan render lists every broken rule, then writes the briefs and the index once the plan holds them all", (testContext) => {
  const { repo, planFolder, plan, writePlan, runPlan, readJson, readText } =
    createRepoWithFilledPlan(testContext)

  writePlan({
    ...plan,
    leaves: [
      plan.leaves[0],
      buildLeaf({ estimateLines: 500, lane: "Day view", needs: [] }),
    ],
  })
  assert.deepEqual(runPlan("render", "NC-1499"), {
    exitCode: 3,
    output: "",
    errorOutput: `The plan of NC-1499 breaks 2 rule(s) and cannot be approved. Correct plan.json, then run pr-tree plan render NC-1499 again
Worth a second look, without holding the approval back:
- lane-with-one-leaf (4.1): the lane "Week view" has a single leaf, 4.1
- lane-with-one-leaf (4.2): the lane "Day view" has a single leaf, 4.2
Broken rules:
- L3 (4.2): the leaf 4.2 is estimated at 500 lines, over the target of 300: split it
- N2 (4.2): the leaf 4.2 needs no contract leaf (4.1), directly or not: the contract goes first
`,
  })
  assert.deepEqual(
    readJson("render.json").problems.map(
      (/** @type {{ rule: string }} */ problem) => problem.rule,
    ),
    ["L3", "N2"],
  )

  writePlan(plan)
  assert.deepEqual(runPlan("render", "NC-1499"), {
    exitCode: 0,
    output: `The plan of NC-1499 holds every rule: 2 leaf or leaves, 2 brief(s) written in ${planFolder}/briefs.
Next: show the plan to the developer and apply their corrections. Once they approve it and give their authorization in their own words: pr-tree plan approve NC-1499 --authorization "<their words>".
`,
    errorOutput: "",
  })
  assert.match(
    readText("briefs/4.2.md"),
    /^You write ONE leaf of the story NC-1499 .*\n## Authorization \(the developer's own words, for this plan\)\n\nThe developer did not approve this leaf as it is: /s,
  )
  assert.match(readText("briefs/4.1.md"), /\nNC-1520 « Planning types »\n/)
  assert.equal(
    fs.readFileSync(path.join(repo.root, ".pr-tree/local/index.md"), "utf8"),
    "# Plans of this clone\n\n- NC-1499 — FLOW regulation editor: planning mode: 2 leaf or leaves, draft\n",
  )

  // A leaf that leaves out what it decided ahead, its no-regression proof and its
  // exclusive resources has none.
  const { decided, regressionProof, uses, ...leafAsWritten } = buildLeaf()
  writePlan({
    ...plan,
    leaves: [
      plan.leaves[0],
      // plan.json may leave out what the code always reads of a leaf.
      /** @type {import("../scripts/lib/plan.mjs").Leaf} */ (leafAsWritten),
    ],
  })
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)
  assert.match(
    readText("briefs/4.2.md"),
    /\n- Nothing was decided ahead for this leaf\.\n/,
  )
  assert.match(
    readText("briefs/4.1.md"),
    /\n- The timeline keeps its 24 columns\.\n/,
  )

  // A warning alone does not hold the plan back.
  writePlan({
    ...plan,
    leaves: [plan.leaves[0], buildLeaf({ lane: "Day view" })],
  })
  assert.match(
    runPlan("render", "NC-1499").output,
    /2 brief\(s\) written in .*\nWorth a second look, without holding the approval back:\n- lane-with-one-leaf \(4\.1\): .*\n- lane-with-one-leaf \(4\.2\): .*\nNext: /,
  )
})

test("plan render reads the repo's prompts, its fixed brief and the other plans, and refuses what it cannot use", (testContext) => {
  const { repo, plan, writePlan, runPlan } =
    createRepoWithFilledPlan(testContext)
  assert.deepEqual(runPlan("render", "NC-9999"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'No plan for the story "NC-9999". Stories with a plan: NC-1499.\n',
  })
  assert.deepEqual(runPlan("render", "NC-1499", "--corrected", "9"), {
    exitCode: 2,
    output: "",
    errorOutput:
      '--corrected names the leaf "9", which the plan of NC-1499 neither has nor had among those the developer decided.\n',
  })

  // The plan is built on the main branch as the remote has it, whatever is checked out:
  // a file committed locally since is not there for a leaf that starts from the remote.
  repo.git("", "update-ref", "refs/remotes/origin/main", "HEAD")
  repo.write("services/frontend/src/planning.ts", "export {}\n")
  repo.commitAll("", "wip: not pushed")
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)
  repo.git("", "update-ref", "refs/remotes/origin/main", "HEAD")
  assert.match(
    runPlan("render", "NC-1499").errorOutput,
    /\nBroken rules:\n- F3 \(4\.1\): the leaf 4\.1 creates services\/frontend\/src\/planning\.ts, which exists already\n$/,
  )
  repo.git("", "update-ref", "-d", "refs/remotes/origin/main")
  repo.git("", "reset", "--quiet", "--hard", "HEAD~1")

  // A tool that does not name the review step: the repo's prompt for it is enough.
  const settings = {
    packages: { frontend: { path: "services/frontend" } },
    tools: { "claude-code": { steps: { simplify: "/simplify" } } },
  }
  repo.write(".pr-tree/settings.json", settings)
  assert.match(
    runPlan("render", "NC-1499").errorOutput,
    /\nBroken rules:\n- T1: nobody knows how to do the step "review" with the tool claude-code: /,
  )
  repo.write(".pr-tree/prompts/review.md", "Review the diff for bugs.\n")
  repo.write(".pr-tree/prompts/notes.txt", "not a prompt\n")
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)

  // A plan folder that cannot be read keeps its line in the index, and the others theirs.
  repo.write(".pr-tree/local/plans/week-view/plan.json", { story: {} })
  repo.write(".pr-tree/local/plans/month-view/notes.md", "no plan yet\n")
  repo.write(".pr-tree/local/plans/.DS_Store", "")
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)
  assert.equal(
    fs.readFileSync(path.join(repo.root, ".pr-tree/local/index.md"), "utf8"),
    "# Plans of this clone\n\n- NC-1499 — FLOW regulation editor: planning mode: 2 leaf or leaves, draft\n- month-view: its plan.json is missing or refused (pr-tree status month-view says why)\n- week-view: its plan.json is missing or refused (pr-tree status week-view says why)\n",
  )

  repo.write(".pr-tree/brief-fixed.md", "Our rules.\n{steps}\n")
  assert.match(
    runPlan("render", "NC-1499").errorOutput,
    /^\.pr-tree\/brief-fixed\.md is refused:\n- the slot \{where\} is missing\n/,
  )
  writePlan(plan)
})

test("what the developer decided stays as decided from one render to the next, until they correct it again", (testContext) => {
  const { repo, plan, writePlan, runPlan, readJson } =
    createRepoWithFilledPlan(testContext)
  /** @param {Partial<import("../scripts/lib/plan.mjs").Leaf>} changes */
  const writePlanWithDecidedLeaf = (changes) =>
    writePlan({
      ...plan,
      leaves: [
        plan.leaves[0],
        buildLeaf({ decidedBy: "developer", ...changes }),
      ],
    })
  writePlanWithDecidedLeaf({ estimateLines: 150 })
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)

  // A model changes the leaf: every render says so, not only the first one.
  writePlanWithDecidedLeaf({ estimateLines: 200 })
  for (const _attempt of [1, 2])
    assert.match(
      runPlan("render", "NC-1499").errorOutput,
      /\nBroken rules:\n- K1 \(4\.2\): the leaf 4\.2 was decided by the developer and differs from what they decided: /,
    )
  assert.equal(
    readJson("render.json").leavesDecidedByDeveloper[0].estimateLines,
    150,
  )

  // Without a correction of the developer on record, the orchestrator cannot say the
  // leaf was corrected again.
  assert.deepEqual(runPlan("render", "NC-1499", "--corrected", "4.2"), {
    exitCode: 2,
    output: "",
    errorOutput:
      '--corrected is refused: a leaf the developer decided changes only on a new correction of theirs, and none waits in the inbox of NC-1499:\n- for the leaf 4.2: when they corrected it in the chat, record their words first with pr-tree inbox add NC-1499 --type plan-correction --leaf 4.2 --words "<their words, unchanged>"; when they did not, undo your change of it, or ask them to correct the leaf in the page\n',
  })
  // The developer corrects the leaf again: the new value is what they decided.
  assert.equal(
    repo.runPrTree(
      "",
      "inbox",
      "add",
      "NC-1499",
      "--type",
      "plan-correction",
      "--leaf",
      "4.2",
      "--words",
      "200 lines, with its tests.",
    ).exitCode,
    0,
  )
  assert.equal(runPlan("render", "NC-1499", "--corrected", "4.2").exitCode, 0)
  assert.equal(
    readJson("render.json").leavesDecidedByDeveloper[0].estimateLines,
    200,
  )
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)

  // The developer drops the leaf they had decided: naming it lets the plan go without it.
  writePlan({ ...plan, leaves: [plan.leaves[0]] })
  assert.match(
    runPlan("render", "NC-1499").errorOutput,
    /\nBroken rules:\n- K1 \(4\.2\): /,
  )
  assert.equal(runPlan("render", "NC-1499", "--corrected", "4.2").exitCode, 0)
  assert.deepEqual(readJson("render.json").leavesDecidedByDeveloper, [])
})

test("plan approve stamps a rendered plan that holds every rule, writes plan.md and the authorization in the briefs", (testContext) => {
  const { repo, planFolder, plan, writePlan, runPlan, readJson, readText } =
    createRepoWithFilledPlan(testContext)
  /** @param {string[]} words */
  const refusalOf = (...words) => {
    const { exitCode, errorOutput } = runPlan("approve", "NC-1499", ...words)
    return `${exitCode} ${errorOutput}`
  }
  assert.equal(
    refusalOf("--authorization", "  "),
    `2 The developer's own words are missing: their authorization with --authorization, or, for a plan approved before, their approval of the change with --change. Usage: ${APPROVE_USAGE}\n`,
  )
  // A plan never approved has no authorization to keep.
  assert.equal(
    refusalOf("--change", "Ok for me."),
    "2 The plan of NC-1499 was never approved, so no authorization can be kept: its first approval carries the developer's own words, with --authorization.\n",
  )
  assert.equal(
    refusalOf("--authorization", AUTHORIZATION),
    "2 plan.json was never rendered: run pr-tree plan render NC-1499 first, so that what is approved is what was checked.\n",
  )
  writePlan({ ...plan, leaves: [plan.leaves[0], buildLeaf({ tests: [] })] })
  runPlan("render", "NC-1499")
  assert.equal(
    refusalOf("--authorization", AUTHORIZATION),
    "3 The plan of NC-1499 breaks 1 rule(s) and cannot be approved:\n- L5 (4.2): the leaf 4.2 expects no test\n",
  )
  writePlan(plan)
  assert.equal(
    refusalOf("--authorization", AUTHORIZATION),
    "2 plan.json changed since it was last rendered: run pr-tree plan render NC-1499 first, so that what is approved is what was checked.\n",
  )

  runPlan("render", "NC-1499")
  // A fixed brief that lost a slot since the render stops the approval before its stamp.
  repo.write(".pr-tree/brief-fixed.md", "Our rules.\n{steps}\n")
  assert.match(
    refusalOf("--authorization", AUTHORIZATION),
    /^2 \.pr-tree\/brief-fixed\.md is refused:\n/,
  )
  assert.equal(readJson("plan.json").approval, undefined)
  fs.rmSync(path.join(repo.root, ".pr-tree/brief-fixed.md"))
  // So does a rule that broke since the render without a change of the plan: the
  // settings no longer declare the leaves' package.
  const settingsFile = path.join(repo.root, ".pr-tree/settings.json")
  const settingsText = fs.readFileSync(settingsFile, "utf8")
  repo.write(".pr-tree/settings.json", {
    ...JSON.parse(settingsText),
    packages: {},
  })
  assert.match(
    refusalOf("--authorization", AUTHORIZATION),
    /^3 The plan of NC-1499 breaks 2 rule\(s\) and cannot be approved:\n- L2 \(4\.1\): /,
  )
  fs.writeFileSync(settingsFile, settingsText)
  runPlan("render", "NC-1499")
  assert.deepEqual(
    runPlan("approve", "NC-1499", "--authorization", AUTHORIZATION),
    {
      exitCode: 0,
      output: `The plan of NC-1499 is approved, with the developer's authorization: « ${AUTHORIZATION} »
Written: ${planFolder}/plan.md, and the brief of each leaf with the authorization.
Any change of plan.json from now on makes the plan a draft again, to render and approve again.
`,
      errorOutput: "",
    },
  )
  const { approval } = readJson("plan.json")
  assert.match(approval.at, /^\d{4}-\d\d-\d\d$/)
  assert.match(approval.hash, /^[0-9a-f]{64}$/)
  assert.deepEqual(
    { ...approval, at: "", hash: "" },
    {
      at: "",
      hash: "",
      via: "chat",
      authorization: AUTHORIZATION,
      fingerprint: {
        gitCommit: repo.git("", "rev-parse", "HEAD"),
        jira: [],
        specs: [
          {
            file: "sources/specs/editor-modes.md",
            sha256:
              "d5a5cfce4015158e3b7ec36faf1d87fbe57994415096c7c9c5e1e15b67364198",
          },
        ],
      },
    },
  )
  assert.deepEqual(readJson("plan-approved.json"), readJson("plan.json"))
  assert.match(
    readText("plan.md"),
    /^# Plan — NC-1499: FLOW regulation editor: planning mode\n\nApproved by the developer on \d{4}-\d\d-\d\d, in the chat\. Built on commit [0-9a-f]{40}; specs: sources\/specs\/editor-modes\.md\.\n/,
  )
  assert.match(
    readText("briefs/4.2.md"),
    /\nOn \d{4}-\d\d-\d\d the developer approved this: « For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves\. »\n/,
  )
  assert.match(
    repo.runPrTree("", "status", "NC-1499").output,
    /^NC-1499: FLOW regulation editor: planning mode; plan approved on \d{4}-\d\d-\d\d; tool claude-code\n/,
  )
  assert.match(
    fs.readFileSync(path.join(repo.root, ".pr-tree/local/index.md"), "utf8"),
    /\n- NC-1499 — .*: 2 leaf or leaves, approved on \d{4}-\d\d-\d\d, built on commit [0-9a-f]{40}\n$/,
  )

  // The plan changes after its approval: a draft again, for status and for the index.
  // The change touches the leaf 4.1 and leaves the leaf 4.2 as it was approved.
  const approvedPlan = readJson("plan.json")
  writePlan({
    ...approvedPlan,
    developerDecisions: ["The header comes later."],
    leaves: [
      { ...approvedPlan.leaves[0], estimateLines: 70 },
      approvedPlan.leaves[1],
    ],
  })
  const renderOfChange = runPlan("render", "NC-1499")
  assert.equal(renderOfChange.errorOutput, "")
  assert.match(
    renderOfChange.output,
    /\nSince the plan the developer approved on \d{4}-\d\d-\d\d:\n- leaves changed: 4\.1 \(estimateLines\)\n- changed beside the leaves: developerDecisions\nNext: show the developer what changed\. The leaves it does not touch can still be launched\. Once they approve the change in their own words: pr-tree plan approve NC-1499 --change "<their words>", which keeps their authorization\.\n$/,
  )
  assert.match(
    readText("briefs/4.1.md"),
    /\nThe developer did not approve this leaf as it is: their authorization is written here when they do\./,
  )
  assert.match(
    readText("briefs/4.2.md"),
    /\nOn \d{4}-\d\d-\d\d the developer approved this: « /,
  )
  assert.match(
    repo.runPrTree("", "status", "NC-1499").output,
    /; plan changed since its approval on \d{4}-\d\d-\d\d: a draft again; tool claude-code\nChanged since that approval, and waiting for yours: leaves changed: 4\.1 \(estimateLines\); changed beside the leaves: developerDecisions\n/,
  )
  assert.match(
    fs.readFileSync(path.join(repo.root, ".pr-tree/local/index.md"), "utf8"),
    /2 leaf or leaves, changed since its approval on \d{4}-\d\d-\d\d: a draft again\n$/,
  )

  // The developer approves the change alone: the authorization they gave stays, and
  // the stamp keeps what the change covered.
  assert.equal(
    refusalOf("--change", "Ok.", "--authorization", AUTHORIZATION),
    "2 An approval comes one way: give --inbox, --authorization or --change, not several.\n",
  )
  assert.equal(
    runPlan("approve", "NC-1499", "--change", " Ok for the smaller header. ")
      .output,
    `The change of the plan of NC-1499 is approved (leaves changed: 4.1 (estimateLines); changed beside the leaves: developerDecisions). The developer's authorization of ${approval.at} is kept: « ${AUTHORIZATION} »
Written: ${planFolder}/plan.md, and the brief of each leaf with the authorization.
Any change of plan.json from now on makes the plan a draft again, to render and approve again.
`,
  )
  const planWithChangeApproved = readJson("plan.json")
  assert.deepEqual(planWithChangeApproved.approval, {
    ...approval,
    hash: planWithChangeApproved.approval.hash,
    changes: [
      {
        at: approval.at,
        via: "chat",
        words: "Ok for the smaller header.",
        leaves: ["4.1"],
      },
    ],
  })
  assert.notEqual(planWithChangeApproved.approval.hash, approval.hash)
  assert.deepEqual(readJson("plan-approved.json"), planWithChangeApproved)
  assert.match(
    readText("plan.md"),
    /\nChanges of the plan approved since, the authorization kept: on \d{4}-\d\d-\d\d, in the chat \(4\.1\)\.\n/,
  )
  assert.match(
    readText("briefs/4.1.md"),
    /\nOn \d{4}-\d\d-\d\d the developer approved this: « /,
  )

  // An agent was started on the leaf 4.2: its brief is the one it received, and what the
  // leaf promised when the plan was approved no longer changes.
  repo.write(
    path.join(planFolder, "launches.jsonl"),
    `${JSON.stringify({
      leaf: "4.2",
      at: "2026-12-01T09:12:00.000Z",
      slot: 0,
      briefHash: "9c1e",
      kind: "first-run",
      branch: "NC-1520-day-timeline",
      worktree:
        "/home/dev/navixis/.pr-tree/local/worktrees/NC-1499-day-timeline",
      base: "origin/feature/NC-1520",
    })}\n`,
  )
  repo.write(
    path.join(planFolder, "briefs/4.2.md"),
    "The brief the agent got.\n",
  )
  writePlan({
    ...approvedPlan,
    leaves: [
      approvedPlan.leaves[0],
      { ...approvedPlan.leaves[1], kind: "logic" },
    ],
  })
  assert.match(
    runPlan("render", "NC-1499").errorOutput,
    /\nBroken rules:\n- K2 \(4\.2\): the leaf 4\.2 was launched and its "kind" changed since: /,
  )
  assert.equal(readText("briefs/4.2.md"), "The brief the agent got.\n")
})

test("a plan is approved for the code of a commit: a repo without one renders, and is refused the approval", (testContext) => {
  const { repo, approvedSpecs } = createRepoToPlan(testContext)
  fs.rmSync(path.join(repo.root, ".git"), { recursive: true })
  repo.git("", "init", "--quiet", "--initial-branch=main")
  repo.runPrTree("", "plan", "init", "NC-1499", "--specs", approvedSpecs)
  repo.write(
    ".pr-tree/local/plans/NC-1499/plan.json",
    buildPlan({ approval: undefined }),
  )
  // Without a commit, no file exists yet for the plan to modify.
  assert.match(
    repo.runPrTree("", "plan", "render", "NC-1499").errorOutput,
    /\nBroken rules:\n- F3 \(4\.2\): the leaf 4\.2 modifies services\/frontend\/src\/dayTimeline\.tsx, which neither exists nor is created by a leaf it needs\n$/,
  )
  const plan = buildPlan({ approval: undefined })
  repo.write(".pr-tree/local/plans/NC-1499/plan.json", {
    ...plan,
    leaves: [plan.leaves[0]],
  })
  assert.equal(repo.runPrTree("", "plan", "render", "NC-1499").exitCode, 0)
  assert.equal(
    repo.runPrTree(
      "",
      "plan",
      "approve",
      "NC-1499",
      "--authorization",
      AUTHORIZATION,
    ).errorOutput,
    "The repo has no commit yet: a plan is approved for the code of a commit.\n",
  )
})
