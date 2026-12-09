// @ts-check
// pr-tree plan init run as a process, in a repository built for the test.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { buildPlan } from "./support/planFixtures.mjs"
import { createRepoToPlan } from "./support/repoToPlan.mjs"
import { APPROVED_SPECS_TEXT } from "./support/specsFixtures.mjs"

/** @param {string} file */
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"))

test("plan init copies the approved specs, writes the brief and a plan with no leaf, then keeps a plan that was filled", (testContext) => {
  const { repo, approvedSpecs, planFolder } = createRepoToPlan(testContext)
  repo.write(".pr-tree/local/plans/week-view/plan.json", buildPlan())
  assert.deepEqual(
    repo.runPrTree(
      "services",
      "plan",
      "init",
      "NC-1499",
      "--title",
      "FLOW regulation editor: planning mode",
      "--specs",
      approvedSpecs,
    ),
    {
      exitCode: 0,
      output: `The plan of NC-1499 has 1 source(s): sources/specs/editor-modes.md.\nplan.json is written with no leaf.\nNext: read ${planFolder}/plan-brief.md and the code the leaves will touch, fill ${planFolder}/plan.json, then run pr-tree plan render NC-1499.\n`,
      errorOutput: "",
    },
  )
  assert.equal(
    fs.readFileSync(
      path.join(planFolder, "sources/specs/editor-modes.md"),
      "utf8",
    ),
    APPROVED_SPECS_TEXT,
  )
  assert.deepEqual(readJson(path.join(planFolder, "plan.json")), {
    story: { key: "NC-1499", title: "FLOW regulation editor: planning mode" },
    settings: {
      tool: "claude-code",
      lineTarget: 300,
      lineLimit: 400,
      agentsPerWave: 2,
      handover: "draft-pr",
      quickReviewUnder: 100,
      orchestratorLeafUnder: 80,
      targets: "story",
    },
    leaves: [],
    questions: [],
    developerDecisions: [],
  })
  const brief = fs.readFileSync(path.join(planFolder, "plan-brief.md"), "utf8")
  assert.equal(
    brief.slice(0, brief.indexOf("## The rules")),
    `# Plan brief — NC-1499: FLOW regulation editor: planning mode

Read this, then the code the leaves will touch, then fill \`plan.json\` beside this file: one leaf per small PR. Do not write \`decidedBy\`, \`developerDecisions\`, a question's \`answer\` or \`approval\`: they are the developer's.

## Approved specs

### sources/specs/editor-modes.md — approved on 2026-11-26

- DayTimeline: To create
- WeekGrid: To adapt
- Shared rules

A \`ui\` leaf names one of these files in \`specs.file\`, as written above, and the components it implements in \`specs.components\`.

## Packages of the repo

- \`frontend\`: services/frontend

Exclusive resources, that one agent at a time may use: e2e-stack.

## The plan's settings

They come from the developer's preferences and are already in \`plan.json\`. The developer changes them, not you.

- tool: claude-code
- line target: 300; line limit: 400
- a leaf's estimate counts its added or modified lines the way \`pr-tree lines\` will count them: no file left out; each line of the files these globs match counts its weight: **/*.test.* at 0.5, **/*.spec.* at 0.5, **/tests/** at 0.5, **/__tests__/** at 0.5, **/test/** at 0.5, **/__mocks__/** at 0.5 (the first glob that matches decides); every other line counts 1
- agents per wave: 2
- a leaf estimated under 80 lines may be written by the orchestrator (\`writtenBy: "orchestrator"\`)
- targets: story, every leaf's PR targets the story's branch; pr-tree computes the branches from it and from the leaves' tickets

`,
  )
  assert.match(brief, /\n## Other plans of this clone\n\n- week-view\n$/)

  // The orchestrator filled the plan: reading the sources again keeps it.
  repo.write(path.join(planFolder, "plan.json"), buildPlan())
  repo.runPrTree("", "plan", "render", "NC-1499")
  repo.write(path.join(planFolder, "plan.md"), "# Plan\n")
  assert.equal(fs.existsSync(path.join(planFolder, "briefs/4.2.md")), true)
  assert.match(
    repo.runPrTree("", "plan", "init", "NC-1499").output,
    /\nplan\.json is kept as it is, with its 2 leaf or leaves \(--reset empties it\)\.\n/,
  )
  assert.equal(readJson(path.join(planFolder, "plan.json")).leaves.length, 2)
  assert.match(
    repo.runPrTree("", "plan", "init", "NC-1499", "--reset").output,
    /\nplan\.json is written with no leaf\.\n/,
  )
  // What was said of the earlier plan went with it, and the index follows.
  assert.deepEqual(
    ["render.json", "plan.md", "briefs/4.2.md"].map((file) =>
      fs.existsSync(path.join(planFolder, file)),
    ),
    [false, false, false],
  )
  assert.equal(
    fs.readFileSync(path.join(repo.root, ".pr-tree/local/index.md"), "utf8"),
    "# Plans of this clone\n\n- NC-1499 — NC-1499: 0 leaf or leaves, draft\n- week-view — FLOW regulation editor: planning mode: 2 leaf or leaves, approved on 2026-11-26, built on commit 34ee98aa6\n",
  )
  // Without a title, the story's key stands for it.
  assert.deepEqual(readJson(path.join(planFolder, "plan.json")).story, {
    key: "NC-1499",
    title: "NC-1499",
  })
})

test("plan init is refused for a story that cannot name a folder, without a tool, with a draft and without any source", (testContext) => {
  const { repo, approvedSpecs, draftSpecs } = createRepoToPlan(testContext)
  /** @param {string[]} words */
  const refusalOf = (...words) => {
    const { exitCode, errorOutput } = repo.runPrTree(
      "",
      "plan",
      "init",
      ...words,
    )
    return `${exitCode} ${errorOutput}`
  }
  assert.equal(
    refusalOf("../NC-1499", "--specs", approvedSpecs),
    '2 "../NC-1499" cannot name a plan: a story is a ticket key or a slug, made of letters and digits joined by hyphens (NC-1499, week-view).\n',
  )
  assert.equal(
    refusalOf("NC-1499", "--specs", approvedSpecs, "--specs", draftSpecs),
    `2 The specs files cannot be sources of the plan:\n- ${draftSpecs} is a draft: it has no line "Approved by the developer on <date>"\n`,
  )
  assert.equal(
    refusalOf("NC-1499"),
    "2 The plan of NC-1499 has no source: give at least one approved specs file with --specs <file>.\n",
  )
  assert.equal(
    refusalOf("NC-1499", "--specs"),
    "2 Usage: pr-tree plan init <story> [--title <title>] [--specs <approved specs file>]… [--reset]\n",
  )
  repo.write(".pr-tree/settings.json", {})
  assert.equal(
    refusalOf("NC-1499", "--specs", approvedSpecs),
    '2 No AI tool is chosen for the plan: set "defaultTool" in .pr-tree/settings.json, or "tool" in the preferences.\n',
  )
})
