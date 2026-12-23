// @ts-check
// The steps read from GitHub: the pull request, its captures, its checks, the
// developer's review and the merge. Each is given what GitHub said and answers with a
// state and what was seen.
import assert from "node:assert/strict"
import { test } from "node:test"
import { findLeafPlace } from "../scripts/lib/leafPlace.mjs"
import { describeStep } from "../scripts/lib/statusText.mjs"
import { LEAF_STEPS } from "../scripts/lib/stepCatalog.mjs"
import {
  findTargetBranchOfEachLeaf,
  findTargetBranches,
} from "../scripts/lib/targetBranches.mjs"
import {
  buildCheckRun,
  buildPrFacts,
  buildReadyEvent,
  buildReviewThread,
} from "./support/githubFixtures.mjs"
import {
  buildFactsOfNc1435,
  buildSettings,
  computeLeafOfNc1435,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
  NC_1435_LAUNCH,
  NC_1435_LEAF,
} from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import {
  buildReportOfNc1435,
  NC_1435_GIT_FACTS,
} from "./support/sessionFixtures.mjs"

/** The draft the agent of NC-1435 opened: stacked, it targets the branch of the leaf 2. */
const DRAFT = { number: 2102, base: "NC-1434-seed-serial-selection" }
const READY = {
  ...DRAFT,
  isDraft: false,
  events: [buildReadyEvent("2026-11-27T10:12:29Z")],
}

/**
 * The line `pr-tree status` prints for one step of the leaf NC-1435.
 * @param {string} stepId
 * @param {Parameters<typeof computeLeafOfNc1435>} leafInputs the facts that differ from
 *   the real session's, then the leaf, the settings or the place when they differ
 */
function describeStepOfNc1435(stepId, ...leafInputs) {
  const stepIndex = LEAF_STEPS.findIndex((step) => step.id === stepId)
  return describeStep(
    computeLeafOfNc1435(...leafInputs).steps[stepIndex],
    stepIndex + 1,
    LEAF_STEPS[stepIndex].label.en,
  )
}

test("the pull request is done once opened as a draft into the right branch and reviewed by its author", () => {
  assert.equal(
    describeStepOfNc1435("pr", {
      pr: buildPrFacts({
        ...DRAFT,
        threads: [
          buildReviewThread(true, "dev-account", 1),
          buildReviewThread(false, "dev-account", 2),
        ],
      }),
    }),
    "[x] 8. Draft PR and self-review (pr): done, observed by github; #2102 draft, into NC-1434-seed-serial-selection; 1 self-review(s), 1 thread(s) resolved, 1 open",
  )
  // Once the leaf it is stacked on is merged, it targets its own target branch.
  assert.equal(
    describeStepOfNc1435("pr", {
      pr: buildPrFacts({
        ...READY,
        base: "feature/NC-1394",
        state: "MERGED",
        mergedAt: "2026-11-27T11:00:00Z",
      }),
    }),
    "[x] 8. Draft PR and self-review (pr): done, observed by github; #2102 merged, into feature/NC-1394; 1 self-review(s), 0 thread(s) resolved, 0 open",
  )
  assert.equal(
    describeStepOfNc1435("pr", { pr: null }),
    "[ ] 8. Draft PR and self-review (pr): waiting, observed by github",
  )
})

test("a pull request into another branch, or closed without being merged, fails; one opened ready or not self-reviewed waits", () => {
  assert.deepEqual(
    [
      { pr: buildPrFacts({ ...DRAFT, base: "main" }) },
      { pr: buildPrFacts({ ...DRAFT, state: "CLOSED" }) },
      { pr: buildPrFacts({ ...DRAFT, isDraft: false }) },
      { pr: buildPrFacts({ ...DRAFT, reviewAuthors: ["another-reviewer"] }) },
    ].map((facts) => describeStepOfNc1435("pr", facts)),
    [
      "[!] 8. Draft PR and self-review (pr): failed, observed by github; #2102 draft, into main; it must target feature/NC-1394 or NC-1434-seed-serial-selection",
      "[!] 8. Draft PR and self-review (pr): failed, observed by github; #2102 closed without being merged, into NC-1434-seed-serial-selection",
      "[ ] 8. Draft PR and self-review (pr): waiting, observed by github; #2102 ready, into NC-1434-seed-serial-selection; it was not opened as a draft",
      "[ ] 8. Draft PR and self-review (pr): waiting, observed by github; #2102 draft, into NC-1434-seed-serial-selection; its author has not reviewed it",
    ],
  )
  // A comment of the author holding the marker counts as a review; another's does not.
  const commentedDraft = (/** @type {string} */ login) => ({
    pr: buildPrFacts({
      ...DRAFT,
      reviewAuthors: [],
      comments: [
        { login, body: "## Claude PR Review\n\nNo finding." },
        { login: "dev-account", body: "Pushed the fix." },
      ],
    }),
  })
  assert.deepEqual(
    [commentedDraft("dev-account"), commentedDraft("another-reviewer")].map(
      (facts) => describeStepOfNc1435("pr", facts),
    ),
    [
      "[x] 8. Draft PR and self-review (pr): done, observed by github; #2102 draft, into NC-1434-seed-serial-selection; 1 self-review(s), 0 thread(s) resolved, 0 open",
      "[ ] 8. Draft PR and self-review (pr): waiting, observed by github; #2102 draft, into NC-1434-seed-serial-selection; its author has not reviewed it",
    ],
  )
  // A repo that asks for no self-review, and a leaf that is not stacked.
  assert.equal(
    describeStepOfNc1435(
      "pr",
      { pr: buildPrFacts({ ...DRAFT, reviewAuthors: [] }) },
      { settings: buildSettings({ steps: { pr: { selfReview: "off" } } }) },
    ),
    "[x] 8. Draft PR and self-review (pr): done, observed by github; #2102 draft, into NC-1434-seed-serial-selection; 0 self-review(s), 0 thread(s) resolved, 0 open",
  )
  assert.equal(
    describeStepOfNc1435(
      "pr",
      { pr: buildPrFacts(DRAFT) },
      { place: { parentBranch: null } },
    ),
    "[!] 8. Draft PR and self-review (pr): failed, observed by github; #2102 draft, into NC-1434-seed-serial-selection; it must target feature/NC-1394",
  )
})

test("the captures of a ui leaf are images in the pull request, with the agent's comparison when the plan asks for a regression proof", () => {
  const uiLeaf = { ...NC_1435_LEAF, kind: /** @type {const} */ ("ui") }
  const withImages = {
    ...DRAFT,
    body: "![before](https://example.com/a.png) ![after](https://example.com/b.png)",
  }
  const reportWithRegression = {
    report: {
      ...buildReportOfNc1435(),
      regression: { pairs: 34, differingPixels: 0 },
    },
    acceptedAt: "2026-11-27T08:30:00.000Z",
  }
  assert.deepEqual(
    [
      describeStepOfNc1435("captures-pr", { pr: buildPrFacts(DRAFT) }),
      describeStepOfNc1435(
        "captures-pr",
        { pr: buildPrFacts(DRAFT) },
        { leaf: uiLeaf },
      ),
      describeStepOfNc1435(
        "captures-pr",
        { pr: buildPrFacts(withImages) },
        { leaf: uiLeaf },
      ),
      describeStepOfNc1435(
        "captures-pr",
        { pr: buildPrFacts(withImages) },
        { leaf: { ...uiLeaf, regressionProof: true } },
      ),
      describeStepOfNc1435(
        "captures-pr",
        { pr: buildPrFacts(withImages), report: reportWithRegression },
        { leaf: { ...uiLeaf, regressionProof: true } },
      ),
      describeStepOfNc1435("captures-pr", { pr: null }, { leaf: uiLeaf }),
    ],
    [
      " -  9. Captures in the PR (captures-pr): not-applicable",
      "[ ] 9. Captures in the PR (captures-pr): waiting, observed by github; 0 image(s) in the PR's description",
      "[x] 9. Captures in the PR (captures-pr): done, observed by github; 2 image(s) in the PR's description",
      "[ ] 9. Captures in the PR (captures-pr): waiting, observed by github; 2 image(s) in the PR's description; the regression proof the plan asks for is not in the report",
      "[x] 9. Captures in the PR (captures-pr): done, observed by github; 2 image(s) in the PR's description; 34 before / after pair(s), 0 differing pixel(s), as the agent says",
      "[ ] 9. Captures in the PR (captures-pr): waiting, observed by github",
    ],
  )
})

test("the checks of a pull request fail on a failed one, run while one runs, and are cancelled, not failed, when one was only cancelled", () => {
  const green = [
    buildCheckRun("lint", "SUCCESS"),
    buildCheckRun("tests", "SUCCESS"),
    buildCheckRun("e2e", "SKIPPED"),
  ]
  assert.deepEqual(
    [
      green,
      [...green, buildCheckRun("storybook", "")],
      // A job cancelled with no failed step: GitHub's own text shows it like a failure.
      [...green, buildCheckRun("storybook", "CANCELLED")],
      [
        ...green,
        buildCheckRun("storybook", "CANCELLED"),
        buildCheckRun("build", ""),
        buildCheckRun("audit", "FAILURE"),
      ],
      [
        ...green,
        buildCheckRun("storybook", "CANCELLED"),
        buildCheckRun("build", ""),
      ],
      // The commit has no check yet.
      [],
    ].map((checks) =>
      describeStepOfNc1435("ci", { pr: buildPrFacts({ ...DRAFT, checks }) }),
    ),
    [
      "[x] 11. PR checks (ci): done, observed by github; 2 passed, 1 skipped",
      "[>] 11. PR checks (ci): running, observed by github; running: storybook; 2 passed, 1 skipped",
      "[~] 11. PR checks (ci): cancelled, observed by github; cancelled: storybook (nothing failed: to run again); 2 passed, 1 skipped",
      "[!] 11. PR checks (ci): failed, observed by github; failed: audit; cancelled: storybook; running: build; 2 passed, 1 skipped",
      "[>] 11. PR checks (ci): running, observed by github; cancelled: storybook; running: build; 2 passed, 1 skipped",
      "[ ] 11. PR checks (ci): waiting, observed by github; no check on the PR's last commit yet",
    ],
  )
  assert.equal(
    describeStepOfNc1435("ci", { pr: null }),
    "[ ] 11. PR checks (ci): waiting, observed by github",
  )
})

test("the review is the developer's move once the agent reported, and done once the pull request is ready with no push since", () => {
  assert.deepEqual(
    [
      { pr: buildPrFacts(DRAFT) },
      // The agent has not reported yet.
      { pr: buildPrFacts(DRAFT), report: null },
      // Ready, and GitHub did not say when the branch was last pushed to.
      { pr: buildPrFacts(READY) },
      { pr: buildPrFacts(READY, "2026-11-27T10:00:00Z") },
      { pr: buildPrFacts(READY, "2026-11-27T10:30:00Z") },
      // Opened ready by the agent: nobody reviewed it.
      {
        pr: buildPrFacts({ ...DRAFT, isDraft: false }, "2026-11-27T10:00:00Z"),
      },
      // Merged: no push can follow, so none is missing.
      {
        pr: buildPrFacts({
          ...READY,
          state: "MERGED",
          mergedAt: "2026-11-27T11:00:00Z",
        }),
      },
      { pr: buildPrFacts({ ...DRAFT, isDraft: false }), report: null },
      // Merged without ever having been marked ready.
      {
        pr: buildPrFacts({
          ...DRAFT,
          isDraft: false,
          state: "MERGED",
          mergedAt: "2026-11-27T11:00:00Z",
        }),
      },
      // Made a draft again after a first review, then pushed to: a draft like another.
      {
        pr: buildPrFacts({ ...READY, isDraft: true }, "2026-11-27T10:30:00Z"),
      },
      { pr: buildPrFacts({ ...DRAFT, state: "CLOSED" }) },
      { pr: null },
    ].map((facts) => describeStepOfNc1435("developer-review", facts)),
    [
      "[@] 13. Reviewed by you (developer-review): yours, observed by github; the PR is a draft; the agent reported: review it on GitHub and mark it ready",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github; the PR is a draft",
      "[x] 13. Reviewed by you (developer-review): done, observed by github; marked ready 2026-11-27T10:12:29Z; pushes after that could not be read",
      "[x] 13. Reviewed by you (developer-review): done, observed by github; marked ready 2026-11-27T10:12:29Z",
      "[@] 13. Reviewed by you (developer-review): yours, observed by github; a push reached the PR after your review: make it a draft and mark it ready again once reviewed",
      "[@] 13. Reviewed by you (developer-review): yours, observed by github; the PR was opened ready, which is no review: make it a draft; the agent reported: review it on GitHub and mark it ready",
      "[x] 13. Reviewed by you (developer-review): done, observed by github; marked ready 2026-11-27T10:12:29Z",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github; the PR was opened ready, which is no review: make it a draft",
      "[x] 13. Reviewed by you (developer-review): done, observed by github; merged without having been marked ready",
      "[@] 13. Reviewed by you (developer-review): yours, observed by github; the PR is a draft; the agent reported: review it on GitHub and mark it ready",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github",
    ],
  )
})

test("a pull request can be merged once reviewed, its checks green, the leaves it needs merged and its base its own target branch", () => {
  const readyIntoTarget = buildPrFacts(
    { ...READY, base: "feature/NC-1394" },
    "2026-11-27T10:00:00Z",
  )
  const everyNeedMerged = { neededLeafIdsAwaited: [] }
  assert.deepEqual(
    [
      describeStepOfNc1435(
        "merged",
        { pr: readyIntoTarget },
        { place: everyNeedMerged },
      ),
      // The leaf it needs is not merged, and its pull request still targets that leaf's branch.
      describeStepOfNc1435("merged", {
        pr: buildPrFacts(READY, "2026-11-27T10:00:00Z"),
      }),
      describeStepOfNc1435(
        "merged",
        { pr: buildPrFacts({ ...DRAFT, base: "feature/NC-1394" }) },
        { place: everyNeedMerged },
      ),
      describeStepOfNc1435(
        "merged",
        {
          pr: {
            ...readyIntoTarget,
            checks: [{ name: "tests", result: "running" }],
          },
        },
        { place: everyNeedMerged },
      ),
      // A repo without the step of the pull request's checks does not wait for them.
      describeStepOfNc1435(
        "merged",
        {
          pr: {
            ...readyIntoTarget,
            checks: [{ name: "tests", result: "running" }],
          },
        },
        {
          place: everyNeedMerged,
          settings: buildSettings({ steps: { ci: { enabled: false } } }),
        },
      ),
      describeStepOfNc1435(
        "merged",
        {
          pr: buildPrFacts({
            ...READY,
            base: "feature/NC-1394",
            state: "MERGED",
            mergedAt: "2026-11-27T11:00:00Z",
          }),
        },
        { place: everyNeedMerged },
      ),
      describeStepOfNc1435(
        "merged",
        {
          pr: buildPrFacts({
            ...READY,
            base: "feature/NC-1394",
            state: "CLOSED",
          }),
        },
        { place: everyNeedMerged },
      ),
      // A leaf that is not stacked, whose pull request targets a wrong branch: the step
      // of the pull request says so.
      describeStepOfNc1435(
        "merged",
        { pr: buildPrFacts(READY, "2026-11-27T10:00:00Z") },
        { place: { ...everyNeedMerged, parentBranch: null } },
      ),
      describeStepOfNc1435("merged", { pr: null }),
    ],
    [
      "[@] 14. Merged (merged): yours, observed by github; can be merged now",
      "[ ] 14. Merged (merged): waiting, observed by github; waits for the leaves 2; its PR still targets the branch of the leaf it is stacked on; not merged",
      "[ ] 14. Merged (merged): waiting, observed by github; not merged",
      "[ ] 14. Merged (merged): waiting, observed by github; not merged",
      "[@] 14. Merged (merged): yours, observed by github; can be merged now",
      "[x] 14. Merged (merged): done, observed by github; merged 2026-11-27T11:00:00Z",
      "[ ] 14. Merged (merged): waiting, observed by github; not merged",
      "[ ] 14. Merged (merged): waiting, observed by github; not merged",
      "[ ] 14. Merged (merged): waiting, observed by github",
    ],
  )
})

test("a leaf's place gives its target branch, the branch of the leaf it is stacked on and the leaves it still waits for", () => {
  const contractLeaf = buildLeaf({
    id: "4.1",
    slug: "planning-types",
    kind: "contract",
    needs: [],
  })
  const stackedLeaf = buildLeaf({ needs: ["4.1"], stackedOn: "4.1" })
  const plan = buildPlan({ leaves: [contractLeaf, stackedLeaf] })
  const settings = buildSettings()
  const placeFacts = {
    plan,
    settings,
    targetOfLeaf: findTargetBranchOfEachLeaf(
      findTargetBranches(plan, settings),
    ),
    cancelledLeafIds: [],
  }
  // Nothing launched: the branch of the leaf it is stacked on is the one it will get.
  assert.deepEqual(
    findLeafPlace({
      ...placeFacts,
      leaf: stackedLeaf,
      launchesOfPlan: [],
      mergedLeafIds: [],
    }),
    {
      targetBranch: "feature/NC-1520",
      parentBranch: "NC-1520-planning-types",
      neededLeafIdsAwaited: ["4.1"],
    },
  )
  // The developer gave up the leaf it needs: it no longer waits for it.
  assert.deepEqual(
    findLeafPlace({
      ...placeFacts,
      leaf: stackedLeaf,
      launchesOfPlan: [],
      mergedLeafIds: [],
      cancelledLeafIds: ["4.1"],
    }).neededLeafIdsAwaited,
    [],
  )
  // Launched and merged: its branch is the one of its last launch.
  assert.deepEqual(
    findLeafPlace({
      ...placeFacts,
      leaf: stackedLeaf,
      launchesOfPlan: [
        { ...NC_1435_LAUNCH, leaf: "4.1", branch: "NC-1520-types-first-try" },
        { ...NC_1435_LAUNCH, leaf: "4.1", branch: "NC-1520-types" },
      ],
      mergedLeafIds: ["4.1"],
    }),
    {
      targetBranch: "feature/NC-1520",
      parentBranch: "NC-1520-types",
      neededLeafIdsAwaited: [],
    },
  )
  assert.deepEqual(
    findLeafPlace({
      ...placeFacts,
      leaf: contractLeaf,
      launchesOfPlan: [],
      mergedLeafIds: [],
    }),
    {
      targetBranch: "feature/NC-1520",
      parentBranch: null,
      neededLeafIdsAwaited: [],
    },
  )
})

test("with a label as the sign of review, the label counts, on a draft too, until a push comes after it", () => {
  const settings = buildSettings({ github: { reviewedLabel: "reviewed" } })
  const LABELLED = {
    ...DRAFT,
    labels: [{ name: "reviewed", addedAt: "2026-11-27T10:12:29Z" }],
  }
  assert.deepEqual(
    [
      { pr: buildPrFacts(LABELLED, "2026-11-27T10:00:00Z") },
      { pr: buildPrFacts(LABELLED, "2026-11-27T10:30:00Z") },
      // Ready without the label: marking it ready is not the sign here.
      { pr: buildPrFacts(READY) },
      {
        pr: buildPrFacts({
          ...READY,
          state: "MERGED",
          mergedAt: "2026-11-27T11:00:00Z",
        }),
      },
      {
        pr: buildPrFacts({
          ...LABELLED,
          isDraft: false,
          state: "MERGED",
          mergedAt: "2026-11-27T11:00:00Z",
        }),
      },
    ].map((facts) =>
      describeStepOfNc1435("developer-review", facts, { settings }),
    ),
    [
      '[x] 13. Reviewed by you (developer-review): done, observed by github; labelled "reviewed" 2026-11-27T10:12:29Z',
      '[@] 13. Reviewed by you (developer-review): yours, observed by github; a push reached the PR after your review: take the label "reviewed" off and put it on again once reviewed',
      '[@] 13. Reviewed by you (developer-review): yours, observed by github; the PR has no label "reviewed"; the agent reported: review it on GitHub and put the label "reviewed" on it',
      '[x] 13. Reviewed by you (developer-review): done, observed by github; merged without the label "reviewed"',
      '[x] 13. Reviewed by you (developer-review): done, observed by github; labelled "reviewed" 2026-11-27T10:12:29Z',
    ],
  )
})

test("a size GitHub gave, excluded files included, never fails the code step", () => {
  const line = describeStepOfNc1435("code", {
    git: { ...NC_1435_GIT_FACTS, commits: [] },
    pr: buildPrFacts({ ...DRAFT, additions: 900 }),
  })
  assert.match(line, /^\[ \] 3\. /)
  assert.match(line, /900/)
})

test("a reviewed label whose time GitHub no longer gives counts, and says the pushes could not be compared", () => {
  assert.equal(
    describeStepOfNc1435(
      "developer-review",
      {
        pr: buildPrFacts(
          { ...DRAFT, labels: [{ name: "reviewed", addedAt: null }] },
          "2026-11-27T10:30:00Z",
        ),
      },
      { settings: buildSettings({ github: { reviewedLabel: "reviewed" } }) },
    ),
    '[x] 13. Reviewed by you (developer-review): done, observed by github; labelled "reviewed"; pushes after that could not be read',
  )
})

test("in a repo without the report step, the review is the developer's move once the agent's PR is opened and self-reviewed", () => {
  const settings = buildSettings({ steps: { report: { enabled: false } } })
  assert.deepEqual(
    [
      { pr: buildPrFacts(DRAFT), report: null },
      // Without a report, the orchestrator has no check to make: none is waited for.
      { pr: buildPrFacts(DRAFT), report: null, check: null },
      { pr: buildPrFacts({ ...DRAFT, reviewAuthors: [] }), report: null },
    ].map((facts) =>
      describeStepOfNc1435("developer-review", facts, { settings }),
    ),
    [
      "[@] 13. Reviewed by you (developer-review): yours, observed by github; the PR is a draft; the agent reported: review it on GitHub and mark it ready",
      "[@] 13. Reviewed by you (developer-review): yours, observed by github; the PR is a draft; the agent reported: review it on GitHub and mark it ready",
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github; the PR is a draft",
    ],
  )
})

test("while a follow-up works, the review waits, whatever sign of review the pull request still carries", () => {
  const settings = buildSettings({ github: { reviewedLabel: "reviewed" } })
  const labelled = buildPrFacts(
    {
      ...DRAFT,
      labels: [{ name: "reviewed", addedAt: "2026-11-27T08:40:00Z" }],
    },
    "2026-11-27T08:35:00Z",
  )
  const launches = [
    NC_1435_LAUNCH,
    {
      ...NC_1435_LAUNCH,
      kind: /** @type {const} */ ("follow-up"),
      at: "2026-11-27T09:00:00.000Z",
    },
  ]
  assert.deepEqual(
    [{ pr: labelled }, { pr: labelled, launches }].map((facts) =>
      describeStepOfNc1435("developer-review", facts, { settings }),
    ),
    [
      '[x] 13. Reviewed by you (developer-review): done, observed by github; labelled "reviewed" 2026-11-27T08:40:00Z',
      "[ ] 13. Reviewed by you (developer-review): waiting, observed by github",
    ],
  )
})
