// @ts-check
// What waits for the orchestrator, in which order and with what to run: the queue
// computed from facts built by hand, then pr-tree next run as a process.
import assert from "node:assert/strict"
import { test } from "node:test"
import { hashPlan } from "../scripts/lib/approval.mjs"
import {
  describeOrchestratorQueue,
  listItemsNotShownYet,
  nameOrchestratorItem,
} from "../scripts/lib/orchestratorQueue.mjs"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"
import { buildInboxItem } from "./support/inboxFixtures.mjs"
import {
  buildSettings,
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
} from "./support/leafFactsFixtures.mjs"
import { ASKED_QUESTION, buildQuestion } from "./support/questionFixtures.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
} from "./support/stackedStory.mjs"

const CANCELLED_CHECKS = [
  buildCheckRun("lint", "SUCCESS"),
  buildCheckRun("storybook", "CANCELLED"),
]

test("the plan's changes come first, then its approval, the answers to apply, the review comments, the reports to check and the checks to run again", () => {
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      // Reported, never checked, and a check of its pull request was cancelled.
      2: buildFactsOfReportedLeaf(
        "2",
        { checks: CANCELLED_CHECKS },
        { check: null },
      ),
      // Checked, with one answer to apply and one question still open.
      3: buildFactsOfReportedLeaf(
        "3",
        {},
        {
          questions: [
            {
              ...buildQuestion("3/1", "answered"),
              answer: {
                option: 1,
                words: "Twelve is enough.",
                at: "2026-11-27T08:50:00.000Z",
                via: "page",
                inboxItem: "20261127T085000000Z-00-answer-a1b2c3",
              },
            },
            buildQuestion("3/2", "open"),
          ],
        },
      ),
      4: FACTS_OF_LEAF_NEVER_LAUNCHED,
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: {
        isPushed: true,
        pr: buildPrFacts({
          number: 2110,
          base: "main",
          checks: CANCELLED_CHECKS,
        }),
      },
    },
    inboxItems: [
      buildInboxItem("plan-approved", {
        authorization: "Go ahead.",
        planHash: "0f0f",
      }),
      buildInboxItem("plan-correction", { leaf: "4", words: "Split it." }),
      buildInboxItem("plan-correction", { words: "Too many leaves." }),
      buildInboxItem("plan-setting", { setting: "lineTarget", value: 250 }),
      buildInboxItem("plan-answer", { question: "q2", words: "Keep both." }),
      buildInboxItem("plan-answer", { question: "q3", option: 0 }),
      // Not the orchestrator's to apply from the inbox: the question carries it.
      buildInboxItem("answer", { question: "3/1", option: 1 }),
    ],
    reviewCommentsToHandle: [
      {
        leaf: "3",
        pr: 2103,
        threadUrl:
          "https://github.com/example-org/navixis/pull/2103#discussion_r1",
        file: "services/frontend/src/dayTimeline.tsx",
        line: 42,
        comment: {
          id: "PRRC_3",
          url: "https://github.com/example-org/navixis/pull/2103#discussion_r3",
          author: "dev-account",
          writtenAt: "2026-11-27T08:55:00Z",
          text: "1",
        },
        earlierComments: [
          {
            id: "PRRC_1",
            url: "https://github.com/example-org/navixis/pull/2103#discussion_r1",
            author: null,
            writtenAt: "2026-11-27T08:30:00Z",
            text: "Overflows on a phone.",
          },
          {
            id: "PRRC_2",
            url: "https://github.com/example-org/navixis/pull/2103#discussion_r2",
            author: "dev-account",
            writtenAt: "2026-11-27T08:40:00Z",
            text: "🤖 Two ways:\n1. Wrap\n2. Hide",
          },
        ],
      },
      // A second comment of the same pull request, about a whole file: the same item.
      {
        leaf: "3",
        pr: 2103,
        threadUrl:
          "https://github.com/example-org/navixis/pull/2103#discussion_r5",
        file: "services/frontend/src/weekGrid.tsx",
        line: null,
        comment: {
          id: "PRRC_5",
          url: "https://github.com/example-org/navixis/pull/2103#discussion_r5",
          author: "dev-account",
          writtenAt: "2026-11-27T08:57:00Z",
          text: "Rename it to WeekGrid.",
        },
        earlierComments: [],
      },
    ],
  })
  assert.deepEqual(
    state.orchestratorQueue.map(({ type, leaf }) => [type, leaf]),
    [
      ["apply-correction", "4"],
      ["apply-correction", null],
      ["apply-correction", null],
      ["apply-correction", null],
      ["apply-correction", null],
      ["approve-plan", null],
      ["apply-answer", "3"],
      ["review-comment", "3"],
      ["check-report", "2"],
      ["rerun-ci", "2"],
      ["rerun-ci", null],
    ],
  )
  assert.equal(
    describeOrchestratorQueue("NC-1499", state.orchestratorQueue),
    [
      "What waits for the orchestrator on NC-1499, in the order to do it:",
      "1. apply-correction: the developer corrects the leaf 4: « Split it. »",
      "   Do: change plan.json, then: pr-tree plan render NC-1499 --corrected 4; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-correction-a1b2c3",
      "2. apply-correction: the developer corrects the plan: « Too many leaves. »",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-correction-a1b2c3",
      "3. apply-correction: the developer set lineTarget to 250",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-setting-a1b2c3",
      "4. apply-correction: the developer answered the plan's question q2: « Keep both. »",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-answer-a1b2c3",
      "5. apply-correction: the developer answered the plan's question q3: option 0, from 0",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-answer-a1b2c3",
      "6. approve-plan: the developer's approval in the inbox is of a plan that is approved already",
      "   Do: pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-approved-a1b2c3",
      "7. apply-answer: the developer answered the question 3/1 « Keep the 24 columns on a phone? »: « No, 12 — Twelve is enough. »",
      "   Do: act on the answer, then: pr-tree question apply NC-1499 3/1 --how <commit|no-change|new-leaf|designer-asked|brief-note|asked-back>",
      "8. review-comment: the developer wrote 2 review comments on the pull request #2103 of the leaf 3",
      "   In services/frontend/src/dayTimeline.tsx, line 42: https://github.com/example-org/navixis/pull/2103#discussion_r1",
      "   Before: a deleted account, 2026-11-27T08:30:00Z: « Overflows on a phone. »",
      "   Before: dev-account, 2026-11-27T08:40:00Z: « 🤖 Two ways:",
      "     1. Wrap",
      "     2. Hide »",
      "   Comment PRRC_3: dev-account, 2026-11-27T08:55:00Z: « 1 »",
      "   In services/frontend/src/weekGrid.tsx: https://github.com/example-org/navixis/pull/2103#discussion_r5",
      "   Comment PRRC_5: dev-account, 2026-11-27T08:57:00Z: « Rename it to WeekGrid. »",
      '   Do: act on the 2 together. A question: answer it in its thread, with a comment that starts with « 🤖 ». The changes asked: give them all to ONE follow-up agent, never one agent per comment (one commit per comment is fine): pr-tree launch 3 --story NC-1499 --follow-up "<each change asked, with its thread>". Then mark handled the comments you did not answer in their thread (those answered are left out by themselves): pr-tree review-comment done NC-1499 PRRC_3 PRRC_5',
      "9. check-report: the agent of the leaf 2 reported, and its work is not checked at the last commit of its pull request #2102",
      "   Do: pr-tree check 2 --story NC-1499",
      "10. rerun-ci: a check of the pull request #2102 of the leaf 2 was cancelled",
      "   Do: gh run list --branch NC-1434-seed-serial-selection --commit 10e7f9c91a7209a0f723fccf607189070c7a786a --status cancelled, then for each run it lists: gh run rerun <run>",
      "11. rerun-ci: a check of the pull request #2110 of feature/NC-1499 was cancelled",
      "   Do: gh run list --branch feature/NC-1499 --commit 10e7f9c91a7209a0f723fccf607189070c7a786a --status cancelled, then for each run it lists: gh run rerun <run>",
    ].join("\n"),
  )
})

/** What this clone has of each leaf of the stacked plan, by default nothing. */
const NOTHING_LEFT_IN_CLONE = Object.fromEntries(
  ["2", "3", "4"].map((leafId) => [
    leafId,
    { hasWorktree: false, hasLocalBranch: false },
  ]),
)
const MERGED = /** @type {const} */ ({
  state: "MERGED",
  mergedAt: "2026-11-27T08:50:00Z",
})

/**
 * @param {Parameters<typeof computeStateOfPlan>[0]} facts
 * @returns {string[]} the queue as `next` prints it, without its first line
 */
const describeQueueOf = (facts) =>
  describeOrchestratorQueue(
    "NC-1499",
    computeStateOfPlan(facts).orchestratorQueue,
  )
    .split("\n")
    .slice(1)

test("a follow-up to launch, a merged leaf to clean up, an agent that left no trace and a stacked pull request to retarget", () => {
  assert.deepEqual(
    describeQueueOf({
      plan: buildStackedPlan(),
      factsOfLeaves: {
        2: buildFactsOfReportedLeaf("2", MERGED),
        // Stacked on the leaf 2, which is merged, and still targeting its branch.
        3: buildFactsOfReportedLeaf("3"),
        // At work since 8:02, its last commit made at 8:20; it is 9:00.
        4: buildFactsOfReportedLeaf(
          "4",
          {},
          {
            report: null,
            runs: [
              {
                kind: "marker",
                step: "code",
                mark: "start",
                at: "2026-11-27T08:05:00.000Z",
                head: "c7cffd9c4e650a08be8a6f68a339b70bcf0e2ed4",
              },
            ],
          },
        ),
      },
      leftInCloneOfLeaves: {
        ...NOTHING_LEFT_IN_CLONE,
        2: { hasWorktree: true, hasLocalBranch: true },
        3: { hasWorktree: true, hasLocalBranch: true },
      },
      inboxItems: [
        buildInboxItem("changes-requested", { leaf: "3", words: "Rename it." }),
        // Its agent is at work: the changes wait for its report.
        buildInboxItem("changes-requested", { leaf: "4", words: "Faster." }),
        // No follow-up can be launched on these two any more.
        buildInboxItem("changes-requested", { leaf: "2", words: "Too late." }),
        buildInboxItem("changes-requested", { leaf: "9", words: "Gone." }),
      ],
    }),
    [
      "1. launch-follow-up: the developer asks for changes on the leaf 3: « Rename it. »",
      '   Do: pr-tree launch 3 --story NC-1499 --follow-up "<what to do, from the developer\'s words>"; start the agent on the brief the command prints; pr-tree inbox done NC-1499 20261127T084500000Z-00-changes-requested-a1b2c3',
      "2. launch-follow-up: the developer asked for changes on the leaf 2, « Too late. », and its pull request is no longer open",
      "   Do: tell the developer, then: pr-tree inbox done NC-1499 20261127T084500000Z-00-changes-requested-a1b2c3",
      "3. launch-follow-up: the developer asked for changes on the leaf 9, « Gone. », and the plan no longer has it",
      "   Do: tell the developer, then: pr-tree inbox done NC-1499 20261127T084500000Z-00-changes-requested-a1b2c3",
      "4. cleanup: the leaf 2 is merged, and this clone still has its worktree and its branch",
      "   Do: pr-tree cleanup 2 --story NC-1499; it checks by itself that no process runs from the worktree, and refuses when one does: stopping them (--stop-processes) is the developer's call, ask them first",
      "5. stalled: the agent of the leaf 4 left no commit and no recorded run for 40 minutes",
      '   Do: look at the agent; at work: pr-tree launch 4 --story NC-1499 --agent <its reference>, which counts its silence from now on; stopped or dead, and it cannot be sent back to work: pr-tree launch 4 --story NC-1499 --replace-agent "<why it stopped>", then start a fresh agent with the brief printed',
      "6. retarget: the leaf 2, which the leaf 3 is stacked on, is merged, and the pull request #2103 still targets NC-1434-seed-serial-selection",
      "   Do: gh pr edit 2103 --base feature/NC-1499",
    ],
  )
})

test("picked leaves are launched as far as slots are free, a pick with nothing left is closed, and a wave is offered only when nothing is picked", () => {
  const stackedPlan = buildStackedPlan()
  // The stacked plan, approved, whose leaf 4 needs no other leaf: it can be launched as
  // the leaf 2 can.
  const planWithLeaf4Free = buildStackedPlan({
    leaves: stackedPlan.leaves.map((leaf) =>
      leaf.id === "4" ? { ...leaf, needs: [] } : leaf,
    ),
  })
  const neverLaunched = {
    2: FACTS_OF_LEAF_NEVER_LAUNCHED,
    3: FACTS_OF_LEAF_NEVER_LAUNCHED,
    4: FACTS_OF_LEAF_NEVER_LAUNCHED,
  }
  const pickOf2And4 = buildInboxItem("wave-picked", { leaves: ["2", "4"] })
  const closePick =
    "pr-tree inbox done NC-1499 20261127T084500000Z-00-wave-picked-a1b2c3"
  const launchOf2 =
    "1. launch: the developer picked the leaf 2 to launch, and a slot is free"
  assert.deepEqual(
    [
      describeQueueOf({
        plan: planWithLeaf4Free,
        agentsAtATime: 2,
        factsOfLeaves: neverLaunched,
      }),
      describeQueueOf({
        plan: planWithLeaf4Free,
        agentsAtATime: 1,
        factsOfLeaves: neverLaunched,
        inboxItems: [
          pickOf2And4,
          // The leaf 3 waits for the leaf 2.
          buildInboxItem("wave-picked", { leaves: ["3"] }),
        ],
      }),
      describeQueueOf({
        plan: planWithLeaf4Free,
        agentsAtATime: 2,
        factsOfLeaves: neverLaunched,
        inboxItems: [pickOf2And4],
      }),
      // An agent holds the only slot: neither a follow-up nor a wave is offered.
      describeQueueOf({
        plan: planWithLeaf4Free,
        agentsAtATime: 1,
        factsOfLeaves: {
          ...neverLaunched,
          2: buildFactsOfReportedLeaf("2", null, {
            report: null,
            runs: [],
            git: null,
          }),
          4: buildFactsOfReportedLeaf("4"),
        },
        inboxItems: [
          buildInboxItem("changes-requested", { leaf: "4", words: "Faster." }),
        ],
        now: "2026-11-27T08:10:00.000Z",
      }),
    ],
    [
      [
        "1. offer-wave: free slots: 2 of 2, and nothing is picked; leaves that can be launched: 2, 4",
        "   Do: ask the developer which to launch, 2 at most, or wait for their pick in the page; for a pick given in the chat: pr-tree inbox add NC-1499 --type wave-picked --leaves <leaf>,<leaf>",
      ],
      [
        launchOf2,
        "   Do: pr-tree launch 2 --story NC-1499; start the agent on the brief the command prints",
        "2. launch: no leaf of the developer's pick (3) is left to launch",
        `   Do: ${closePick}`,
      ],
      [
        launchOf2,
        "   Do: pr-tree launch 2 --story NC-1499; start the agent on the brief the command prints",
        "2. launch: the developer picked the leaf 4 to launch, and a slot is free",
        `   Do: pr-tree launch 4 --story NC-1499; start the agent on the brief the command prints; ${closePick}`,
      ],
      [],
    ],
  )

  // The wave offered proposes the first leaves, as many as the free slots, and one
  // leaf per exclusive resource.
  /**
   * @param {number} agentsAtATime
   * @param {string[]} usesOf2And4 the exclusive resources the leaves 2 and 4 use
   */
  const proposeWave = (agentsAtATime, usesOf2And4) =>
    computeStateOfPlan({
      plan: buildStackedPlan({
        leaves: planWithLeaf4Free.leaves.map((leaf) =>
          ["2", "4"].includes(leaf.id) ? { ...leaf, uses: usesOf2And4 } : leaf,
        ),
      }),
      factsOfLeaves: neverLaunched,
      agentsAtATime,
    }).orchestratorQueue[0].wave
  assert.deepEqual(
    [proposeWave(2, []), proposeWave(1, []), proposeWave(2, ["e2e-stack"])],
    [
      { leaves: ["2", "4"], freeSlots: 2, proposed: ["2", "4"] },
      { leaves: ["2", "4"], freeSlots: 1, proposed: ["2"] },
      { leaves: ["2", "4"], freeSlots: 2, proposed: ["2"] },
    ],
  )
})

test("a feature branch whose leaves are all merged asks for its pull request, until it has one; a check that failed on that pull request is told with its commit, and so is a conflict with the main branch; the item to open it names the procedure of the settings", () => {
  const allMerged = {
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", MERGED),
      3: buildFactsOfReportedLeaf("3", { ...MERGED, base: FEATURE_BRANCH }),
      4: buildFactsOfReportedLeaf("4", MERGED),
    },
    leftInCloneOfLeaves: {
      ...NOTHING_LEFT_IN_CLONE,
      4: { hasWorktree: false, hasLocalBranch: true },
    },
  }
  assert.deepEqual(
    [
      describeQueueOf(allMerged),
      describeQueueOf({
        ...allMerged,
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({ number: 2110, base: "main" }),
          },
        },
      }),
      describeQueueOf({
        ...allMerged,
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({
              number: 2110,
              base: "main",
              checks: [
                buildCheckRun("lint", "FAILURE"),
                buildCheckRun("unit", "SUCCESS"),
                buildCheckRun("e2e", "FAILURE"),
              ],
            }),
          },
        },
      }),
      describeQueueOf({
        ...allMerged,
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({
              number: 2110,
              base: "main",
              mergeable: "CONFLICTING",
            }),
          },
        },
      }).slice(0, 2),
    ],
    [
      [
        "1. open-integration-pr: every leaf of feature/NC-1499 is merged, and the branch has no pull request into main",
        "   Do: open the pull request of feature/NC-1499 into main as a draft, through the repo's own procedure for pull requests",
        "2. cleanup: the leaf 4 is merged, and this clone still has its branch",
        "   Do: pr-tree cleanup 4 --story NC-1499; it checks by itself that no process runs from the worktree, and refuses when one does: stopping them (--stop-processes) is the developer's call, ask them first",
      ],
      [
        "1. cleanup: the leaf 4 is merged, and this clone still has its branch",
        "   Do: pr-tree cleanup 4 --story NC-1499; it checks by itself that no process runs from the worktree, and refuses when one does: stopping them (--stop-processes) is the developer's call, ask them first",
      ],
      [
        "1. integration-ci-failed: on the pull request #2110, which takes feature/NC-1499 to main, the commit 10e7f9c failed lint, e2e",
        '   Do: gh pr checks 2110 names the failed runs, gh run view <run> --log-failed shows why; tell the developer what failed. Fix nothing on feature/NC-1499 yourself: a defect of the story is a new leaf, once the developer asks for it (pr-tree inbox add NC-1499 --type plan-correction --words "<their words>")',
        "2. cleanup: the leaf 4 is merged, and this clone still has its branch",
        "   Do: pr-tree cleanup 4 --story NC-1499; it checks by itself that no process runs from the worktree, and refuses when one does: stopping them (--stop-processes) is the developer's call, ask them first",
      ],
      [
        "1. integration-conflicts: the pull request #2110 cannot be merged: feature/NC-1499 conflicts with main",
        "   Do: tell the developer. Only on their word for this merge: merge main into feature/NC-1499 in a worktree of feature/NC-1499, never in the main checkout; resolve a conflict only where both sides are kept as they are, ask the developer for any other; push",
      ],
    ],
  )
  // The settings name what the agents open their pull requests with: so does the item.
  assert.equal(
    describeQueueOf({
      ...allMerged,
      settings: buildSettings({
        tools: {
          "claude-code": { steps: {}, openPr: "the skill open-pull-request" },
        },
      }),
    })[1],
    "   Do: open the pull request of feature/NC-1499 into main as a draft, through the skill open-pull-request (never a bare gh pr create)",
  )
})

test("an approval is acted on only when it is of the plan as it is; a merged pull request asks for no check to run again, nor does one an agent is at work on; no slot is given when more agents work than the plan lets", () => {
  const draft = buildStackedPlan({ approval: undefined })
  const neverLaunched = {
    2: FACTS_OF_LEAF_NEVER_LAUNCHED,
    3: FACTS_OF_LEAF_NEVER_LAUNCHED,
    4: FACTS_OF_LEAF_NEVER_LAUNCHED,
  }
  /** @param {string} planHash the hash of the plan the developer approved */
  const describeApprovalOf = (planHash) =>
    describeQueueOf({
      plan: draft,
      factsOfLeaves: neverLaunched,
      inboxItems: [
        buildInboxItem("plan-approved", {
          authorization: "Go ahead.",
          planHash,
        }),
      ],
    })
  const stackedPlan = buildStackedPlan()
  assert.deepEqual(
    [
      describeApprovalOf(hashPlan(draft)),
      describeApprovalOf("0f0f"),
      describeQueueOf({
        plan: stackedPlan,
        factsOfLeaves: {
          ...neverLaunched,
          2: buildFactsOfReportedLeaf("2", {
            ...MERGED,
            checks: CANCELLED_CHECKS,
          }),
        },
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({
              ...MERGED,
              number: 2110,
              base: "main",
              checks: CANCELLED_CHECKS,
            }),
          },
        },
      }).filter((line) => line.includes("rerun-ci")),
      // The next push of an agent at work runs the checks again.
      describeQueueOf({
        plan: stackedPlan,
        factsOfLeaves: {
          ...neverLaunched,
          2: buildFactsOfReportedLeaf(
            "2",
            { checks: CANCELLED_CHECKS },
            { report: null },
          ),
        },
      }).filter((line) => line.includes("rerun-ci")),
      // Two agents at work, when the developer lowered the agents at a time to one.
      describeQueueOf({
        plan: buildStackedPlan({
          leaves: stackedPlan.leaves.map((leaf) => ({ ...leaf, needs: [] })),
        }),
        agentsAtATime: 1,
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", {}, { report: null, runs: [] }),
          3: buildFactsOfReportedLeaf("3", {}, { report: null, runs: [] }),
          4: FACTS_OF_LEAF_NEVER_LAUNCHED,
        },
        inboxItems: [buildInboxItem("wave-picked", { leaves: ["4"] })],
        now: "2026-11-27T08:10:00.000Z",
      }),
    ],
    [
      [
        "1. approve-plan: the developer approved the plan",
        "   Do: pr-tree plan approve NC-1499 --inbox 20261127T084500000Z-00-plan-approved-a1b2c3",
      ],
      [
        "1. approve-plan: the developer approved the plan, which changed since",
        "   Do: pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-approved-a1b2c3; then ask the developer to read the plan as it is and approve it again",
      ],
      [],
      [],
      [],
    ],
  )
})

test("an agent whose dates cannot be read, or lie in the future, or that the orchestrator saw at work, is not said to have left no trace; a closed integration pull request is to open again", () => {
  const plan = buildStackedPlan()
  const leaf2AtWork = buildFactsOfReportedLeaf("2", {}, { report: null })
  const atWorkWith = (/** @type {string} */ headCommittedAt) =>
    describeQueueOf({
      plan,
      factsOfLeaves: {
        2: {
          ...leaf2AtWork,
          git: leaf2AtWork.git && { ...leaf2AtWork.git, headCommittedAt },
        },
        3: FACTS_OF_LEAF_NEVER_LAUNCHED,
        4: FACTS_OF_LEAF_NEVER_LAUNCHED,
      },
      inboxItems: [buildInboxItem("wave-picked", { leaves: ["2"] })],
    }).filter((line) => line.includes("stalled"))
  assert.deepEqual(
    [
      atWorkWith("not a date"),
      atWorkWith("2026-11-28T00:00:00.000Z"),
      // Its reference noted again a quarter of an hour ago: the orchestrator saw it.
      describeQueueOf({
        plan,
        factsOfLeaves: {
          2: {
            ...leaf2AtWork,
            launches: leaf2AtWork.launches.map((launch) => ({
              ...launch,
              agentNotedAt: "2026-11-27T08:45:00.000Z",
            })),
          },
          3: FACTS_OF_LEAF_NEVER_LAUNCHED,
          4: FACTS_OF_LEAF_NEVER_LAUNCHED,
        },
      }).filter((line) => line.includes("stalled")),
      describeQueueOf({
        plan,
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", MERGED),
          3: buildFactsOfReportedLeaf("3", { ...MERGED, base: FEATURE_BRANCH }),
          4: buildFactsOfReportedLeaf("4", MERGED),
        },
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({ number: 2110, base: "main", state: "CLOSED" }),
          },
        },
      })[0],
    ],
    [
      [
        "2. stalled: the agent of the leaf 2 left no commit and no recorded run for 40 minutes",
      ],
      [],
      [],
      "1. open-integration-pr: every leaf of feature/NC-1499 is merged, and the branch has no open pull request into main",
    ],
  )
})

test("an item not shown yet is told by its type, its leaf, its reason and what to run; an agent that left no trace stays the same item as the minutes pass", () => {
  /**
   * @param {number} minutes
   * @returns {import("../scripts/lib/orchestratorQueue.mjs").OrchestratorItem}
   */
  const buildStalledItem = (minutes) => ({
    type: "stalled",
    leaf: "2",
    reason: `the agent of the leaf 2 left no commit and no recorded run for ${minutes} minutes`,
    action: "look at the agent",
  })
  /**
   * @param {string} questionId
   * @returns {import("../scripts/lib/orchestratorQueue.mjs").OrchestratorItem}
   */
  const buildAnswerItem = (questionId) => ({
    type: "apply-answer",
    leaf: "2",
    reason: `the developer answered the question ${questionId}`,
    action: "act on the answer",
  })
  assert.deepEqual(
    listItemsNotShownYet(
      [buildStalledItem(20), buildAnswerItem("2/1")].map(nameOrchestratorItem),
      [buildStalledItem(40), buildAnswerItem("2/1"), buildAnswerItem("2/2")],
    ),
    [buildAnswerItem("2/2")],
  )
})

test("next prints the wave to offer while an agent works, then the report to check, until it is checked", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const next = () => repo.runPrTree("", "next", "NC-1499").output.split("\n")
  /** @param {number} freeSlots */
  const offerWave = (freeSlots) =>
    `offer-wave: free slots: ${freeSlots} of 2, and nothing is picked; leaves that can be launched: 4.1`
  assert.equal(next()[1], `1. ${offerWave(1)}`)

  openPullRequestAndReport(
    { questions: [ASKED_QUESTION] },
    { isChecked: false },
  )
  assert.deepEqual(
    [next()[1], next()[2], next()[3]],
    [
      "1. check-report: the agent of the leaf 4.2 reported, and its work is not checked at the last commit of its pull request #2105",
      "   Do: pr-tree check 4.2 --story NC-1499",
      `2. ${offerWave(2)}`,
    ],
  )

  openPullRequestAndReport({ questions: [ASKED_QUESTION] })
  assert.equal(next()[1], `1. ${offerWave(2)}`)
})
