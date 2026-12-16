// @ts-check
// The five lines printed once a report is accepted, composed from the leaf's state.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildReportSummary } from "../scripts/lib/reportSummary.mjs"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"
import {
  buildSettings,
  computeLeafOfNc1435,
  NC_1435_LEAF,
  NC_1435_SMOKE_COMMAND,
  NC_1435_SMOKE_RUN,
} from "./support/leafFactsFixtures.mjs"
import { buildReportOfNc1435 } from "./support/sessionFixtures.mjs"

const DRAFT = { number: 2105, base: "NC-1434-seed-serial-selection" }

test("the summary of a report gives the pull request, the size, the checks, the smoke run and the decisions to take", () => {
  const report = buildReportOfNc1435()
  assert.deepEqual(
    buildReportSummary(
      computeLeafOfNc1435({
        pr: buildPrFacts({
          ...DRAFT,
          checks: [
            buildCheckRun("lint", "SUCCESS"),
            buildCheckRun("tests", "FAILURE"),
            buildCheckRun("storybook", "TIMED_OUT"),
          ],
        }),
      }),
      report,
    ),
    [
      "PR: https://github.com/example-org/navixis/pull/2105 (draft, into NC-1434-seed-serial-selection); its step is done",
      "Size: 129 weighted added or modified lines (176 raw, of which 95 at weight 0.5) (target 300, limit 400)",
      "Checks: done on the last commit; CI of the PR: failed (tests, storybook)",
      "Smoke run: none, the plan gives no smoke command",
      `Decisions for the developer: ${report.questions.map((question) => `${question.id}: ${question.text}`).join(" · ")}`,
    ],
  )
  assert.ok(report.questions.length > 0)
})

test("the summary says so when nothing is left to decide, when the repo has no CI step, and when the pull request is not a draft", () => {
  assert.deepEqual(
    buildReportSummary(
      computeLeafOfNc1435(
        {
          pr: buildPrFacts({ ...DRAFT, isDraft: false, checks: [] }),
          runs: [NC_1435_SMOKE_RUN],
        },
        {
          leaf: { ...NC_1435_LEAF, smokeRun: NC_1435_SMOKE_COMMAND },
          settings: buildSettings({ steps: { ci: { enabled: false } } }),
        },
      ),
      { ...buildReportOfNc1435(), questions: [] },
    ),
    [
      "PR: https://github.com/example-org/navixis/pull/2105 (ready, into NC-1434-seed-serial-selection); its step is waiting",
      "Size: 129 weighted added or modified lines (176 raw, of which 95 at weight 0.5) (target 300, limit 400)",
      "Checks: waiting on the last commit; CI of the PR: not a step of this repo",
      "Smoke run: done on the last commit",
      "Decisions for the developer: none",
    ],
  )
})
