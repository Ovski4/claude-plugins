// @ts-check
// The "where we are" block of a pull request: built from facts made by hand, then
// printed by pr-tree pr-context from a leaf's worktree.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { locateLeafFolder, locatePlanFolder } from "../scripts/lib/plan.mjs"
import { describePrContext } from "../scripts/lib/prContext.mjs"
import {
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
} from "./support/leafFactsFixtures.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
} from "./support/stackedStory.mjs"

test("the block names the ticket, the leaf's place, what it builds on with its exports, what comes next, and the stack", () => {
  const plan = buildStackedPlan()
  /**
   * @param {string} leafId
   * @param {Parameters<typeof buildFactsOfReportedLeaf>[1]} pullRequestOfLeaf2
   * @param {Partial<Parameters<typeof describePrContext>[0]>} [changes]
   */
  const describe = (leafId, pullRequestOfLeaf2, changes = {}) =>
    describePrContext({
      plan,
      leafId,
      state: computeStateOfPlan({
        plan,
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", pullRequestOfLeaf2),
          3: buildFactsOfReportedLeaf("3"),
          4: FACTS_OF_LEAF_NEVER_LAUNCHED,
        },
      }),
      exportsOfLeaves: {},
      jiraBaseUrl: null,
      language: "en",
      ...changes,
    }).split("\n")
  const [leaf2, leaf3] = plan.leaves

  assert.deepEqual(
    describe(
      "3",
      {},
      {
        exportsOfLeaves: {
          2: [{ name: "pickSerials" }, { name: "SerialSelection" }],
        },
        jiraBaseUrl: "https://example.atlassian.net/",
      },
    ),
    [
      "## Where we are",
      "",
      `- Ticket: [${leaf3.ticket}](https://example.atlassian.net/browse/${leaf3.ticket})`,
      `- 3 « ${leaf3.title} »: leaf 2 of 3 of NC-1499, lane « ${leaf3.lane} »`,
      "- Builds on:",
      `  - 2 « Seed serial selection » (#2102, open): ${leaf2.purpose} It exports \`pickSerials\`, \`SerialSelection\`.`,
      "- Then come, built on this one: 4 « Seed report »",
      "- Stacked on #2102: this diff shows only this leaf; the pull request will be retargeted to `feature/NC-1499` once #2102 is merged.",
    ],
  )
  assert.deepEqual(
    [
      describe("3", { state: "MERGED", mergedAt: "2026-11-27T08:50:00Z" })[5],
      describe("3", { state: "CLOSED" })[5],
      describe("3", null).slice(5),
    ],
    [
      `  - 2 « Seed serial selection » (#2102, merged): ${leaf2.purpose}`,
      `  - 2 « Seed serial selection » (#2102, closed): ${leaf2.purpose}`,
      [
        `  - 2 « Seed serial selection » (no pull request yet): ${leaf2.purpose}`,
        "- Then come, built on this one: 4 « Seed report »",
        "- Stacked on 2 « Seed serial selection »: this diff shows only this leaf; the pull request will be retargeted to `feature/NC-1499` once 2 « Seed serial selection » is merged.",
      ],
    ],
  )
  assert.deepEqual(
    [describe("2", {}, { language: "fr" }), describe("4", {}).slice(-1)],
    [
      [
        "## Où on en est",
        "",
        "- Ticket: NC-1434",
        "- 2 « Seed serial selection » : feuille 1 sur 3 de NC-1499, voie « seed:clean »",
        "- Ne s'appuie sur aucune autre feuille.",
        `- Viennent ensuite, appuyées sur celle-ci : 3 « ${leaf3.title} »`,
      ],
      ["- No leaf of the plan builds on this one."],
    ],
  )
  assert.match(
    describe(
      "3",
      { state: "MERGED", mergedAt: "2026-11-27T08:50:00Z" },
      { language: "fr" },
    ).join("\n"),
    /\(#2102, fusionnée\).*\n.*\n- Empilée sur #2102 : ce diff ne montre que cette feuille ; la pull request visera `feature\/NC-1499` une fois #2102 fusionnée\.$/,
  )
  assert.match(describe("3", {}, { language: "fr" })[5], /\(#2102, ouverte\)/)
  assert.match(
    describe("3", { state: "CLOSED" }, { language: "fr" })[5],
    /\(#2102, fermée\)/,
  )
  assert.match(
    describe("3", null, { language: "fr" })[5],
    /\(pas encore de pull request\)/,
  )
})

test("a leaf launched from its target branch is not said to be stacked, and a needed leaf the plan lost is named by its id", () => {
  const plan = buildStackedPlan({}, { needs: ["2", "9"] })
  const factsOfLeaf3 = buildFactsOfReportedLeaf("3", {
    base: "feature/NC-1499",
  })
  const block = describePrContext({
    plan,
    leafId: "3",
    state: computeStateOfPlan({
      plan,
      factsOfLeaves: {
        2: buildFactsOfReportedLeaf("2"),
        3: {
          ...factsOfLeaf3,
          launches: factsOfLeaf3.launches.map((launch) => ({
            ...launch,
            base: "feature/NC-1499",
          })),
        },
        4: FACTS_OF_LEAF_NEVER_LAUNCHED,
      },
    }),
    exportsOfLeaves: {},
    jiraBaseUrl: null,
    language: "en",
  }).split("\n")
  assert.deepEqual(block.slice(6), [
    "  - 9 (no pull request yet)",
    "- Then come, built on this one: 4 « Seed report »",
  ])
})

test("pr-context prints the block of the leaf whose worktree it is run from, with what the leaves it needs reported", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const worktree = path.join(path.dirname(repo.root), "NC-1499-day-timeline")
  const printBlock = () => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      worktree,
      "pr-context",
    )
    assert.equal(exitCode, 0, errorOutput)
    return output
  }
  assert.match(
    printBlock(),
    /^## Where we are\n\n- Ticket: NC-1520\n- 4\.2 « Compact day timeline »: leaf 2 of \d of NC-1499, lane « Week view »\n- Builds on:\n {2}- 4\.1 « [^»]* » \(no pull request yet\): [^`]*\n- /,
  )

  // The leaf 4.1 reported what the leaf 4.2 did: its exports are named.
  openPullRequestAndReport()
  const planFolder = locatePlanFolder(repo.root, "NC-1499")
  fs.cpSync(
    locateLeafFolder(planFolder, "4.2"),
    locateLeafFolder(planFolder, "4.1"),
    {
      recursive: true,
      filter: (file) => !/runs|findings|captures/.test(path.basename(file)),
    },
  )
  assert.match(
    printBlock(),
    /\n {2}- 4\.1 « [^»]* » \([^)]*\): .* It exports `/,
  )
})
