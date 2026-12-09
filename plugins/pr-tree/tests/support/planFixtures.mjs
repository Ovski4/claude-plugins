// @ts-check
// A plan as the tests need it: the story NC-1499 of the navixis repo, cut down to two
// leaves of its sub-task NC-1520, with the names the real session used.
import { hashPlan } from "../../scripts/lib/approval.mjs"

/**
 * @param {Partial<import("../../scripts/lib/plan.mjs").Leaf>} [changes]
 * @returns {import("../../scripts/lib/plan.mjs").Leaf}
 */
export const buildLeaf = (changes = {}) => ({
  id: "4.2",
  slug: "day-timeline",
  title: "Compact day timeline",
  ticket: "NC-1520",
  kind: "ui",
  package: "frontend",
  lane: "Week view",
  purpose: "Draw one day of the week planning as a compact timeline.",
  owns: [
    { path: "services/frontend/src/dayTimeline.tsx", change: "modify" },
    { path: "services/frontend/src/dayTimeline.test.tsx", change: "create" },
  ],
  needs: ["4.1"],
  estimateLines: 220,
  wave: 2,
  doneWhen: "The week view shows each day as a compact timeline.",
  tests: ["draws one block per planning slot"],
  context: "The FLOW regulation editor shows a week of planning slots.",
  decided: ["The timeline keeps its 24 columns."],
  regressionProof: false,
  uses: [],
  smokeRun: "test -f services/frontend/src/dayTimeline.tsx",
  specs: {
    file: "sources/specs/editor-modes.md",
    components: ["DayTimeline"],
    designLinks: [],
  },
  ...changes,
})

/**
 * @param {Partial<import("../../scripts/lib/plan.mjs").Plan>} [changes]
 * @returns {import("../../scripts/lib/plan.mjs").Plan}
 */
export function buildPlan(changes = {}) {
  /** @type {import("../../scripts/lib/plan.mjs").Plan} */
  const plan = {
    story: { key: "NC-1499", title: "FLOW regulation editor: planning mode" },
    settings: {
      tool: "claude-code",
      lineTarget: 300,
      lineLimit: 400,
      agentsPerWave: 2,
      handover: "draft-pr",
      quickReviewUnder: 100,
      orchestratorLeafUnder: 80,
      targets: "sub-task",
    },
    leaves: [
      buildLeaf({
        id: "4.1",
        slug: "planning-types",
        title: "Planning types",
        kind: "contract",
        owns: [{ path: "services/frontend/src/planning.ts", change: "create" }],
        needs: [],
        wave: 1,
        estimateLines: 60,
        tests: [],
        specs: undefined,
        writtenBy: "orchestrator",
        smokeRun: undefined,
      }),
      buildLeaf(),
    ],
    questions: [],
    developerDecisions: [],
    approval: {
      at: "2026-11-26",
      hash: "0f3a",
      via: "chat",
      authorization:
        "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves.",
      fingerprint: { gitCommit: "34ee98aa6", jira: [], specs: [] },
    },
    ...changes,
  }
  // The approval of the fixture stands for the plan as it is built, unless a test gives
  // its own.
  return plan.approval && !changes.approval
    ? { ...plan, approval: { ...plan.approval, hash: hashPlan(plan) } }
    : plan
}
