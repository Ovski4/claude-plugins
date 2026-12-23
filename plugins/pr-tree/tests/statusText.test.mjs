// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { listWhatGateWaitsFor } from "../scripts/lib/gate.mjs"
import { describeLeaf, describeState } from "../scripts/lib/statusText.mjs"
import { listEnglishStepLabels } from "../scripts/lib/stepCatalog.mjs"
import {
  buildFactsOfNc1435,
  buildSettings,
  computeLeafOfNc1435,
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
  NC_1435_CHECKS_RUN,
  NC_1435_LEAF,
  NC_1435_SETUP_RUN,
} from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import {
  NC_1435_COMMITS,
  NC_1435_GIT_FACTS,
} from "./support/sessionFixtures.mjs"

const settings = buildSettings({
  steps: { checks: { label: { en: "Tests and lint" } } },
})
const STEP_LABELS = listEnglishStepLabels(settings.steps)

/**
 * @param {Partial<import("../scripts/lib/leafFacts.mjs").LeafFacts>} factChanges
 * @param {import("../scripts/lib/plan.mjs").Leaf} [leaf]
 */
const computeLeaf = (factChanges, leaf) =>
  computeLeafOfNc1435(factChanges, { leaf, settings })

test("a plan is printed leaf by leaf, each step with its state, its proof and what was seen", () => {
  const state = computeStateOfPlan({
    plan: buildPlan({ leaves: [NC_1435_LEAF, buildLeaf()] }),
    settings,
    factsOfLeaves: {
      3: buildFactsOfNc1435(),
      4.2: FACTS_OF_LEAF_NEVER_LAUNCHED,
    },
  })
  assert.equal(
    describeState(state, STEP_LABELS),
    `NC-1499: FLOW regulation editor: planning mode; plan approved on 2026-11-26; tool claude-code
2 leaves: 0 merged, 0 with an agent at work, 0 waiting for you; 0 of 2 slot(s) taken; 1 drift(s) from the plan

Feature branch feature/NC-1499 (NC-1499): 2 leaves
  [ ] 1. Feature branch pushed (branch): waiting, observed by git
  [ ] 2. Its leaves are merged (leaves-merged): waiting, observed by github; 0 / 2
  [ ] 3. PR to the main branch (pr): waiting, observed by github
  [ ] 4. PR checks (ci): waiting, observed by github
  [ ] 5. Merged (merged): waiting, observed by github

Leaf 3: History leftovers (logic, NC-1435, lane seed:clean); 129 weighted lines (176 raw, of which 95 at weight 0.5), target 300, limit 400; agent started 2026-11-27T08:02:11.000Z, reported; status reported
  [x] 1. Worktree setup (setup): done, observed by command; 1 command(s) passed in 41 s
   -  2. "Before" captures (captures-before): not-applicable
  [x] 3. Code and tests (code): done, observed by git; 5 commit(s), 129 weighted added or modified lines (176 raw, of which 95 at weight 0.5) (target 300, limit 400)
  [x] 4. Tests and lint (checks): done, observed by command; 1 command(s) passed in 13 s, 1 skipped
   -  5. Smoke run (smoke): not-applicable
  [x] 6. Simplification (simplify): done, attested by file; 2 kept, one commit each; 2 skipped; 0 left as a question; commits cross-checked on the branch
  [x] 7. Code review (review): done, attested by file; 2 kept, one commit each; 2 skipped; 1 left as a question; commits cross-checked on the branch
  [ ] 8. Draft PR and self-review (pr): waiting, observed by github
   -  9. Captures in the PR (captures-pr): not-applicable
  [x] 10. Final report (report): done, attested by file; 2 question(s) for the developer, 176 lines
  [ ] 11. PR checks (ci): waiting, observed by github
  [ ] 12. Checked by the orchestrator (orchestrator-check): waiting, attested by file; report and 0 risky diff(s) read, 0 departure(s) from the design, at 10e7f9c91; commits reached the PR since: to check again
  [ ] 13. Reviewed by you (developer-review): waiting, observed by github
  [ ] 14. Merged (merged): waiting, observed by github
  Drift, step-out-of-order: report is done while an earlier step is not: pr

Leaf 4.2: Compact day timeline (ui, NC-1520, lane Week view); about 220 lines expected, target 300, limit 400; not launched; status blocked: needs 4.1
  [ ] 1. Worktree setup (setup): waiting, observed by command
  [ ] 2. "Before" captures (captures-before): waiting, observed by file
  [ ] 3. Code and tests (code): waiting, observed by git
  [ ] 4. Tests and lint (checks): waiting, observed by command
  [ ] 5. Smoke run (smoke): waiting, observed by command
  [ ] 6. Simplification (simplify): waiting, attested by file
  [ ] 7. Code review (review): waiting, attested by file
  [ ] 8. Draft PR and self-review (pr): waiting, observed by github
  [ ] 9. Captures in the PR (captures-pr): waiting, observed by github
  [ ] 10. Final report (report): waiting, attested by file
  [ ] 11. PR checks (ci): waiting, observed by github
  [ ] 12. Checked by the orchestrator (orchestrator-check): waiting, attested by file; report and 0 risky diff(s) read, 0 departure(s) from the design, at 10e7f9c91; commits reached the PR since: to check again
  [ ] 13. Reviewed by you (developer-review): waiting, observed by github
  [ ] 14. Merged (merged): waiting, observed by github

[x] done  [>] running  [ ] waiting  [@] yours  [~] cancelled, to run again  [!] failed   -  not applicable. An attested step rests on a file a model wrote; an observed one on what a script saw.`,
  )
  assert.match(
    describeState(
      { ...state, plan: { ...state.plan, approvedAt: null }, groups: [] },
      STEP_LABELS,
    ),
    /^NC-1499: .*; plan not approved yet; tool claude-code\n2 leaves: .*\n\n\[x\] done/,
  )
  assert.match(
    describeState(
      {
        ...state,
        plan: {
          ...state.plan,
          changedSinceApproval: true,
          change: {
            addedLeafIds: ["9.1"],
            removedLeafIds: [],
            changedLeaves: [
              { leaf: "4.2", fields: [{ field: "estimateLines" }] },
            ],
            changedOutsideLeaves: [],
          },
        },
        groups: [],
      },
      STEP_LABELS,
    ),
    /^NC-1499: .*; plan changed since its approval on 2026-11-26: a draft again; tool claude-code\nChanged since that approval, and waiting for yours: leaves added: 9\.1; leaves changed: 4\.2 \(estimateLines\)\n/,
  )
})

test("a leaf at work says what runs, what failed, what is stale and what the size leaves out", () => {
  const atWork = computeLeaf(
    {
      declaredMovedLines: 60,
      runs: [
        NC_1435_SETUP_RUN,
        { ...NC_1435_CHECKS_RUN, head: NC_1435_COMMITS[2].sha },
      ],
      git: { ...NC_1435_GIT_FACTS, commits: NC_1435_COMMITS.slice(0, 4) },
      beforeCaptures: {
        takenAt: "2026-11-27T08:04:00.000Z",
        head: NC_1435_GIT_FACTS.mergeBase,
        captures: [{ file: "week.png", sha256: "6c13" }],
      },
    },
    buildLeaf(),
  )
  const lines = describeLeaf(atWork, STEP_LABELS)
  assert.deepEqual(
    [lines[2], lines[3], lines[4], lines[7]],
    [
      '  [x] 2. "Before" captures (captures-before): done, observed by file; 1 capture(s), taken before the first changed file',
      "  [x] 3. Code and tests (code): done, observed by git; 4 commit(s), 129 weighted added or modified lines (176 raw, of which 95 at weight 0.5), of which 60 moved (target 300, limit 400)",
      "  [ ] 4. Tests and lint (checks): waiting, observed by command; to run again: 1 commit(s) since the last run",
      '  [!] 7. Code review (review): failed, attested by file; "findings[2].commit" is not on the leaf\'s branch: e97645a67 "fix(e2e): keep the delete\'s error when the history rollback fails too | NC-1435"',
    ],
  )

  assert.equal(
    describeLeaf(
      computeLeaf({
        runs: [
          NC_1435_SETUP_RUN,
          { ...NC_1435_CHECKS_RUN, commands: [NC_1435_CHECKS_RUN.commands[1]] },
        ],
      }),
      STEP_LABELS,
    )[4],
    "  [ ] 4. Tests and lint (checks): waiting, observed by command; no command ran: every one was skipped, which is not a pass",
  )

  const running = describeLeaf(
    computeLeafOfNc1435({
      report: null,
      runs: [
        {
          ...NC_1435_SETUP_RUN,
          commands: [
            {
              command: "pnpm install",
              exitCode: 1,
              skipped: false,
              seconds: 3,
            },
          ],
        },
      ],
    }),
    STEP_LABELS,
  )
  assert.deepEqual(
    [running[0], running[1], running[3]],
    [
      "Leaf 3: History leftovers (logic, NC-1435, lane seed:clean); 129 weighted lines (176 raw, of which 95 at weight 0.5), target 300, limit 400; agent at work in slot 0 since 2026-11-27T08:02:11.000Z",
      "  [!] 1. Worktree setup (setup): failed, observed by command; failed: pnpm install",
      "  [ ] 3. Code and tests (code): waiting, observed by git; 5 commit(s), 129 weighted added or modified lines (176 raw, of which 95 at weight 0.5) (target 300, limit 400, without **/*.css)",
    ],
  )
})

test("a size over the limit that the developer accepted lets the gate pass, until the leaf grows past it, compared the way the acceptance counted", () => {
  /**
   * @param {number} acceptedLines
   * @param {"weighted" | "raw"} lineKind
   */
  const computeLeafOverLimit = (acceptedLines, lineKind) =>
    computeLeaf({
      git: {
        ...NC_1435_GIT_FACTS,
        changedFiles: [
          ...NC_1435_GIT_FACTS.changedFiles,
          { path: "e2e/src/seed/fix.ts", change: "added", addedLines: 300 },
        ],
      },
      sizeAcceptance: {
        acceptedLines,
        lineKind,
        words: "ok for this size, the fix belongs here",
        acceptedAt: "2026-12-04T09:00:00.000Z",
        head: NC_1435_COMMITS[4].sha,
      },
    })
  const NOTHING_IN_THE_WAY = {
    hasUncommittedEdit: false,
    commitsNoReviewSaw: [],
  }
  const accepted = computeLeafOverLimit(429, "weighted")
  assert.deepEqual(
    listWhatGateWaitsFor(accepted, STEP_LABELS, NOTHING_IN_THE_WAY),
    [],
  )
  assert.equal(
    describeLeaf(accepted, STEP_LABELS)[3],
    '  [x] 3. Code and tests (code): done, observed by git; 5 commit(s), 429 weighted added or modified lines (476 raw, of which 95 at weight 0.5) (target 300, limit 400); over the limit, accepted by the developer up to 429 lines: "ok for this size, the fix belongs here"',
  )
  const outgrown = computeLeafOverLimit(420, "weighted")
  assert.deepEqual(
    listWhatGateWaitsFor(outgrown, STEP_LABELS, NOTHING_IN_THE_WAY),
    [
      '[!] 3. Code and tests (code): failed, observed by git; 5 commit(s), 429 weighted added or modified lines (476 raw, of which 95 at weight 0.5) (target 300, limit 400); grown past the 420 lines the developer accepted. To do: the developer\'s acceptance covered 420 lines over the limit, and the leaf is now at 429: bring it back to 420 lines or fewer, or ask the developer again and record their words with pr-tree lines --accepted "<their words>".',
    ],
  )
  // An acceptance recorded before the count had weights holds raw lines.
  assert.deepEqual(
    listWhatGateWaitsFor(
      computeLeafOverLimit(476, "raw"),
      STEP_LABELS,
      NOTHING_IN_THE_WAY,
    ),
    [],
  )
  assert.deepEqual(
    listWhatGateWaitsFor(
      computeLeafOverLimit(470, "raw"),
      STEP_LABELS,
      NOTHING_IN_THE_WAY,
    ),
    [
      '[!] 3. Code and tests (code): failed, observed by git; 5 commit(s), 429 weighted added or modified lines (476 raw, of which 95 at weight 0.5) (target 300, limit 400); grown past the 470 raw lines the developer accepted. To do: the developer\'s acceptance covered 470 raw lines over the limit, and the leaf is now at 476: bring it back to 470 raw lines or fewer, or ask the developer again and record their words with pr-tree lines --accepted "<their words>".',
    ],
  )
})

test("the gate waits for every step before the PR that is not done, for commits no review saw and for an uncommitted edit, and says what to do for each", () => {
  const NOTHING_IN_THE_WAY = {
    hasUncommittedEdit: false,
    commitsNoReviewSaw: [],
  }
  assert.deepEqual(
    listWhatGateWaitsFor(computeLeaf({}), STEP_LABELS, NOTHING_IN_THE_WAY),
    [],
  )
  assert.deepEqual(
    listWhatGateWaitsFor(computeLeaf({}), STEP_LABELS, {
      hasUncommittedEdit: true,
      commitsNoReviewSaw: [
        { subject: "feat(e2e): one more table | NC-1435" },
        { subject: "fix(e2e): typo | NC-1435" },
      ],
    }),
    [
      '2 commit(s) came after the last reviewed one and are no kept finding\'s commit, so no review saw them: "feat(e2e): one more table | NC-1435", "fix(e2e): typo | NC-1435". To do: run the review on the leaf\'s diff as it is now, and register its findings again.',
      "A tracked file holds an edit that is not committed: the PR would not hold it. Commit it or discard it, then run again what is recorded for a commit: pr-tree run checks, and pr-tree run smoke when the leaf has a smoke step.",
    ],
  )
  assert.deepEqual(
    listWhatGateWaitsFor(
      computeLeaf(
        {
          report: null,
          runs: [{ ...NC_1435_CHECKS_RUN, head: NC_1435_COMMITS[2].sha }],
          findings: { simplify: null, review: null },
        },
        buildLeaf(),
      ),
      STEP_LABELS,
      NOTHING_IN_THE_WAY,
    ),
    [
      "[>] 1. Worktree setup (setup): running, observed by command. To do: run pr-tree run setup.",
      '[ ] 2. "Before" captures (captures-before): waiting, observed by file. To do: register them with pr-tree capture before <folder>, which is only possible before the leaf changes a file.',
      "[ ] 4. Tests and lint (checks): waiting, observed by command; to run again: 2 commit(s) since the last run. To do: run pr-tree run checks on the last commit, and fix what fails.",
      "[ ] 5. Smoke run (smoke): waiting, observed by command. To do: run pr-tree run smoke on the last commit, and fix what fails.",
      "[ ] 6. Simplification (simplify): waiting, attested by file. To do: register its findings with pr-tree findings simplify <file>.",
      "[ ] 7. Code review (review): waiting, attested by file. To do: register its findings with pr-tree findings review <file>.",
    ],
  )
})
