// @ts-check
// Step "report": attested by the final report the agent registered with
// `pr-tree report`, which compared it with the diff and the findings files.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {{ prUrl?: string, diffLines: number, questions: number }} ReportFacts
 * `prUrl`: absent when the agent stopped before opening the pull request; `questions`: how
 * many go to the developer.
 */

/**
 * Done when a report is accepted for the leaf's last launch: while an agent is at work
 * again on a leaf that reported, the earlier report no longer closes it.
 * Facts: `prUrl`, `diffLines`, `questions` (how many go to the developer).
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateReport({ report }, { isLaunchLive }) {
  if (!report || isLaunchLive) return UNDECIDED
  return {
    state: "done",
    at: report.acceptedAt,
    facts: {
      ...(report.report.prUrl && { prUrl: report.report.prUrl }),
      diffLines: report.report.diffLines,
      questions: report.report.questions.length,
    },
  }
}
