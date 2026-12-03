// @ts-check
// Step "orchestrator-check": attested by the check the orchestrator registered with
// `pr-tree check`, which compared it with the leaf's diff and its pull request.
import { listDepartures } from "../orchestratorCheck.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * @typedef {{ head: string, riskyDiffsRead: number, drawingDepartures: number, note?: string }} OrchestratorCheckFacts
 * `head`: the commit of the pull request the check is of. `riskyDiffsRead`: how many
 * existing files the orchestrator read the diff of. `drawingDepartures`: how many
 * departures from the design it tied to a question.
 */

/**
 * Done when a check is accepted for the last commit of the leaf's pull request: a
 * commit that reaches the pull request afterwards makes the step wait for a new check.
 * Facts: OrchestratorCheckFacts.
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateOrchestratorCheck({ check, pr }) {
  if (!check) return UNDECIDED
  const { head, riskyDiffsRead, note } = check.check
  return {
    state: pr?.headCommit === head ? "done" : null,
    at: check.acceptedAt,
    facts: {
      head,
      riskyDiffsRead: riskyDiffsRead.length,
      drawingDepartures: listDepartures(check.check).length,
      ...(note !== undefined && { note }),
    },
  }
}
