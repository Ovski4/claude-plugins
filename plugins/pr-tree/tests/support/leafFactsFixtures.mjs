// @ts-check
// The facts of a leaf whose agent did everything by the book: the leaf NC-1435 of the
// real session, with the runs and the accepted files pr-tree would have recorded for it.
import {
  computeLeafChecklist,
  computeState,
} from "../../scripts/lib/computeState.mjs"
import { parseSettings } from "../../scripts/lib/settings.mjs"
import { buildLeaf, buildPlan } from "./planFixtures.mjs"
import {
  buildReportOfNc1435,
  buildReviewFindingsOfNc1435,
  buildSimplifyFindingsOfNc1435,
  NC_1435_COMMITS,
  NC_1435_GIT_FACTS,
  NC_1435_MERGE_BASE,
  NC_1435_OWNED_FILES,
} from "./sessionFixtures.mjs"

export const NC_1435_LEAF = buildLeaf({
  id: "3",
  slug: "history-leftovers",
  title: "History leftovers",
  ticket: "NC-1435",
  kind: "logic",
  package: "e2e",
  lane: "seed:clean",
  owns: [...NC_1435_OWNED_FILES],
  needs: ["2"],
  stackedOn: "2",
  estimateLines: 180,
  specs: undefined,
  smokeRun: undefined,
})

/** @type {import("../../scripts/lib/launches.mjs").Launch} */
export const NC_1435_LAUNCH = {
  leaf: "3",
  at: "2026-11-27T08:02:11.000Z",
  slot: 0,
  briefHash: "9c1e",
  kind: "first-run",
  branch: "NC-1435-history-leftovers",
  worktree: "/home/dev/navixis/.claude/worktrees/NC-1394-1435",
  base: "NC-1434-seed-serial-selection",
}

/** @type {import("../../scripts/lib/runs.mjs").CommandRun} */
export const NC_1435_SETUP_RUN = {
  kind: "command",
  step: "setup",
  startedAt: "2026-11-27T08:02:15.000Z",
  endedAt: "2026-11-27T08:03:00.000Z",
  head: NC_1435_MERGE_BASE,
  commands: [
    { command: "pnpm install", exitCode: 0, skipped: false, seconds: 41.2 },
  ],
}

/** @type {import("../../scripts/lib/runs.mjs").CommandRun} */
export const NC_1435_CHECKS_RUN = {
  kind: "command",
  step: "checks",
  startedAt: "2026-11-27T08:19:40.000Z",
  endedAt: "2026-11-27T08:20:00.000Z",
  head: NC_1435_COMMITS[4].sha,
  commands: [
    {
      command: "pnpm --filter @nexelec/e2e exec vitest run",
      exitCode: 0,
      skipped: false,
      seconds: 12.5,
    },
    {
      command: "pnpm exec oxlint {files}",
      exitCode: null,
      skipped: true,
      seconds: 0,
    },
  ],
}

/** The smoke command of a leaf of the e2e package, and its run on the branch's last commit. */
export const NC_1435_SMOKE_COMMAND = "pnpm --filter @nexelec/e2e seed:clean"
/** @type {import("../../scripts/lib/runs.mjs").CommandRun} */
export const NC_1435_SMOKE_RUN = {
  kind: "command",
  step: "smoke",
  startedAt: "2026-11-27T08:20:10.000Z",
  endedAt: "2026-11-27T08:20:20.000Z",
  head: NC_1435_COMMITS[4].sha,
  commands: [
    {
      command: NC_1435_SMOKE_COMMAND,
      exitCode: 0,
      skipped: false,
      seconds: 9.4,
    },
  ],
}

/**
 * Where the leaf stood in its plan: stacked on the leaf 2, whose pull request was open,
 * both ending on the feature branch of their story.
 * @type {import("../../scripts/lib/leafPlace.mjs").LeafPlace}
 */
export const NC_1435_PLACE = {
  targetBranch: "feature/NC-1394",
  parentBranch: "NC-1434-seed-serial-selection",
  neededLeafIdsAwaited: ["2"],
}

/** How far GitHub can be trusted when it answered at the time the state is computed. */
export const GITHUB_JUST_READ = {
  readAt: "2026-11-27T09:00:00.000Z",
  error: null,
  retryAt: null,
}

/**
 * @param {Partial<import("../../scripts/lib/leafFacts.mjs").LeafFacts>} [changes]
 * @returns {import("../../scripts/lib/leafFacts.mjs").LeafFacts}
 */
export const buildFactsOfNc1435 = (changes = {}) => ({
  launches: [NC_1435_LAUNCH],
  runs: [NC_1435_SETUP_RUN, NC_1435_CHECKS_RUN],
  beforeCaptures: null,
  findings: {
    simplify: {
      findingsFile: buildSimplifyFindingsOfNc1435(),
      acceptedAt: "2026-11-27T08:10:00.000Z",
    },
    review: {
      findingsFile: buildReviewFindingsOfNc1435(),
      acceptedAt: "2026-11-27T08:15:00.000Z",
    },
  },
  report: {
    report: buildReportOfNc1435(),
    acceptedAt: "2026-11-27T08:30:00.000Z",
  },
  questions: [],
  // The orchestrator checked the pull request the fixtures open, as it is.
  check: {
    check: {
      head: "10e7f9c91a7209a0f723fccf607189070c7a786a",
      riskyDiffsRead: [],
      drawingDepartures: "none",
    },
    acceptedAt: "2026-11-27T08:40:00.000Z",
  },
  declaredMovedLines: 0,
  sizeAcceptance: null,
  git: NC_1435_GIT_FACTS,
  pr: null,
  ...changes,
})

/** A leaf no agent was started on. */
export const FACTS_OF_LEAF_NEVER_LAUNCHED = buildFactsOfNc1435({
  launches: [],
  runs: [],
  findings: { simplify: null, review: null },
  report: null,
  git: null,
})

/**
 * The settings a settings file gives, in a repo where every package folder exists.
 * @param {object} [settingsFile]
 */
export const buildSettings = (
  settingsFile = { lineCap: { excluded: ["**/*.css"] } },
) =>
  /** @type {import("../../scripts/lib/settings.mjs").Settings} */ (
    parseSettings(JSON.stringify(settingsFile), () => true).settings
  )

/**
 * The state of a leaf whose facts are those of NC-1435, some of them changed.
 * @param {Partial<import("../../scripts/lib/leafFacts.mjs").LeafFacts>} factChanges
 * @param {object} [options]
 * @param {import("../../scripts/lib/plan.mjs").Leaf} [options.leaf]
 * @param {import("../../scripts/lib/settings.mjs").Settings} [options.settings]
 * @param {Partial<import("../../scripts/lib/leafPlace.mjs").LeafPlace>} [options.place]
 *   what differs from the leaf's place in the real session
 */
export const computeLeafOfNc1435 = (
  factChanges,
  { leaf = NC_1435_LEAF, settings = buildSettings(), place = {} } = {},
) =>
  computeLeafChecklist(
    leaf,
    buildFactsOfNc1435(factChanges),
    buildPlan().settings,
    settings,
    { ...NC_1435_PLACE, ...place },
  )

/**
 * The state of a plan on 2026-11-27 at 9:00, GitHub just read: by default in a repo
 * with the default settings, whose approval kept no copy of the plan, whose feature
 * branches are not pushed, whose inbox is empty, whose plan was never rendered, and in a
 * clone that has no worktree and no branch of the leaves.
 * @param {Pick<Parameters<typeof computeState>[0], "plan" | "factsOfLeaves"> & Partial<Parameters<typeof computeState>[0]>} facts
 */
export const computeStateOfPlan = (facts) =>
  computeState({
    approvedPlan: null,
    settings: buildSettings(),
    factsOfFeatureBranches: {
      "feature/NC-1499": { isPushed: false, pr: null },
      "feature/NC-1520": { isPushed: false, pr: null },
    },
    githubHealth: GITHUB_JUST_READ,
    inboxItems: [],
    agentsAtATime: 2,
    render: null,
    leftInCloneOfLeaves: Object.fromEntries(
      facts.plan.leaves.map((leaf) => [
        leaf.id,
        { hasWorktree: false, hasLocalBranch: false },
      ]),
    ),
    now: "2026-11-27T09:00:00.000Z",
    ...facts,
  })

/**
 * @param {{ steps: import("../../scripts/lib/computeState.mjs").StepState[] }} leafState
 * @returns {Record<string, import("../../scripts/lib/computeState.mjs").StepStateName>}
 *   per step id
 */
export const listStateOfEachStep = (leafState) =>
  Object.fromEntries(leafState.steps.map((step) => [step.id, step.state]))
