// @ts-check
// The five lines `pr-tree report` prints once a report is accepted: what the
// orchestrator and the developer read first of a leaf. A script composes them from what
// it saw itself, so that they do not rest on the agent's word. Pure.

/**
 * @param {import("./computeState.mjs").LeafState} leafState the leaf's state, with its
 *   report accepted
 * @param {import("./report.mjs").Report} report
 * @returns {string[]} the pull request, the size, the checks, the smoke run, and the
 *   decisions left to the developer: one line each
 */
export function buildReportSummary(leafState, report) {
  /** @param {string} stepId */
  const findStep = (stepId) =>
    /** @type {import("./computeState.mjs").StepState} */ (
      leafState.steps.find((step) => step.id === stepId)
    )
  const pullRequest = /** @type {import("./steps/pr.mjs").PrStepFacts} */ (
    findStep("pr").facts
  )
  const ci = findStep("ci")
  // A pull request no check ran on yet gives the step no fact.
  const failedChecksOfPr =
    /** @type {Partial<import("./steps/ci.mjs").CiFacts>} */ (ci.facts)
      .failed ?? []
  const smoke = findStep("smoke")
  return [
    `PR: ${pullRequest.url} (${pullRequest.isDraft ? "draft" : "not a draft"}, into ${pullRequest.base})`,
    `Size: ${leafState.lines.count} added or modified lines (target ${leafState.lines.target}, limit ${leafState.lines.limit})`,
    `Checks: ${findStep("checks").state} on the last commit; CI of the PR: ${ci.state}${
      failedChecksOfPr.length ? ` (${failedChecksOfPr.join(", ")})` : ""
    }`,
    `Smoke run: ${
      smoke.state === "not-applicable"
        ? "none, the plan gives no smoke command"
        : `${smoke.state} on the last commit`
    }`,
    `Decisions for the developer: ${
      report.questions.length
        ? report.questions
            .map((question) => `${question.id}: ${question.text}`)
            .join(" · ")
        : "none"
    }`,
  ]
}
