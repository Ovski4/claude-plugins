// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildPlanSummary } from "../scripts/lib/planSummary.mjs"
import { buildSettings } from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

/** @param {import("../scripts/lib/plan.mjs").Plan} plan */
const summarize = (plan) =>
  buildPlanSummary(
    /** @type {import("../scripts/lib/plan.mjs").Plan & { approval: import("../scripts/lib/plan.mjs").Approval }} */ (
      plan
    ),
    buildSettings(),
  )

test("plan.md says what was approved: the settings, each target branch with its leaves, and the waves", () => {
  const summary = summarize(buildPlan())
  assert.equal(
    summary.slice(0, summary.indexOf("### 4.1")),
    `# Plan — NC-1499: FLOW regulation editor: planning mode

Approved by the developer on 2026-11-26, in the chat. Built on commit 34ee98aa6; specs: none.

Authorization, in the developer's own words: « For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves. »

## Settings of the plan

- tool: claude-code
- line target: 300; line limit: 400
- agents per wave: 2
- hand-over: draft-pr
- a review is quick under 100 lines; the orchestrator writes a leaf under 80 estimated lines

## Decisions of the developer

- none

## Target \`feature/NC-1520\`

Why: the branch of a sub-task that has several leaves.

`,
  )
  assert.equal(
    summary.slice(summary.indexOf("### 4.2")),
    `### 4.2 — Compact day timeline

Draw one day of the week planning as a compact timeline.

| Field | Value |
| --- | --- |
| Ticket | NC-1520 |
| Kind | ui |
| Package | frontend |
| Lane | Week view |
| Written by | agent |
| Wave | 2 |
| Needs | 4.1 |
| Stacked on | nothing |
| Estimate | 220 lines |
| Exclusive resources | none |
| Smoke command | \`test -f services/frontend/src/dayTimeline.tsx\` |
| No-regression proof | not asked |
| Decided by | the plan |

Done when: The week view shows each day as a compact timeline.

Files it owns:
- \`services/frontend/src/dayTimeline.tsx\` (modify)
- \`services/frontend/src/dayTimeline.test.tsx\` (create)

Tests expected: draws one block per planning slot

Context: The FLOW regulation editor shows a week of planning slots.

Decided, not to reopen:
- The timeline keeps its 24 columns.

Specs: \`sources/specs/editor-modes.md\`, sections DayTimeline

## Waves, as proposed

- wave 1: 4.1 Planning types
- wave 2: 4.2 Compact day timeline

The developer picks each wave when it is launched: the pick is what counts.
`,
  )
  assert.match(
    summary,
    /\n### 4\.1 — Planning types\n[^]*\n\| Written by \| orchestrator \|\n/,
  )
})

test("plan.md carries the developer's decisions and answers, and what a leaf copies, is stacked on and must prove", () => {
  const plan = buildPlan()
  const summary = summarize({
    ...plan,
    developerDecisions: ["The header comes with the week grid."],
    questions: [
      {
        id: "p1",
        about: ["4.2"],
        text: "Does the timeline keep its 24 columns on a phone?",
        options: ["Yes", "No, 12"],
        answer: 1,
      },
    ],
    approval: {
      .../** @type {import("../scripts/lib/plan.mjs").Approval} */ (
        plan.approval
      ),
      fingerprint: { gitCommit: "34ee98aa6", jira: [], specs: [] },
    },
    leaves: [
      buildLeaf({
        ticket: "NC-1499",
        needs: [],
        stackedOn: "4.1",
        uses: ["e2e-stack"],
        lane: "Day | week",
        regressionProof: true,
        decidedBy: "developer",
        decided: [],
        tests: [],
        specs: {
          file: "sources/specs/editor-modes.md",
          components: ["DayTimeline"],
          designLinks: ["https://www.figma.com/design/abc?node-id=87-91367"],
        },
        sourceToCopy: {
          ref: "origin/NC-1498-old-draft",
          leaveOut: [],
          knownDefects: [
            {
              defect: "the slots overlap at midnight",
              fix: "cut a slot at 24:00",
            },
          ],
        },
      }),
    ],
  })
  for (const expectedText of [
    "Built on commit 34ee98aa6; specs: none.\n",
    "\n## Decisions of the developer\n\n- The header comes with the week grid.\n",
    "\n## Questions the developer answered\n\n- Does the timeline keep its 24 columns on a phone? → No, 12\n",
    "\n## Target `main`\n\nWhy: the main branch, for the leaves that would be alone on a feature branch.\n",
    "\n| Needs | none |\n| Stacked on | 4.1 |\n",
    "\n| Lane | Day \\| week |\n",
    "\n| Exclusive resources | e2e-stack |\n| Smoke command | `test -f services/frontend/src/dayTimeline.tsx` |\n| No-regression proof | before / after captures with their pixel diff |\n| Decided by | developer |\n",
    "\nTests expected: none\n\nContext: The FLOW regulation editor shows a week of planning slots.\n\nSpecs: `sources/specs/editor-modes.md`, sections DayTimeline; design: https://www.figma.com/design/abc?node-id=87-91367\n\nSource to copy: `origin/NC-1498-old-draft`; left out: none\n- known defect: the slots overlap at midnight → cut a slot at 24:00\n",
  ])
    assert.ok(summary.includes(expectedText), expectedText)
})
