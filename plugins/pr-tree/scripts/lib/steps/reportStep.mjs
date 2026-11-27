// @ts-check
// Step "report": attested by the final report the agent registered with
// `pr-tree report`, which compared it with the diff and the findings files.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {{ prUrl: string, diffLines: number, questions: number }} ReportFacts
 * `questions`: how many go to the developer.
 */

/**
 * Done when a report is accepted.
 * Facts: `prUrl`, `diffLines`, `questions` (how many go to the developer).
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateReport({ report }) {
  if (!report) return UNDECIDED
  return {
    state: "done",
    at: report.acceptedAt,
    facts: {
      prUrl: report.report.prUrl,
      diffLines: report.report.diffLines,
      questions: report.report.questions.length,
    },
  }
}
