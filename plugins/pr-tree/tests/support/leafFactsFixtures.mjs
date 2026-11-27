// @ts-check
// The facts of a leaf whose agent did everything by the book: the leaf NC-1435 of the
// real session, with the runs and the accepted files pr-tree would have recorded for it.
import { buildLeaf } from "./planFixtures.mjs"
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
  git: NC_1435_GIT_FACTS,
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
