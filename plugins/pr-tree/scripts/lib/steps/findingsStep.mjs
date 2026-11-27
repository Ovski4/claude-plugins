// @ts-check
// Steps "simplify" and "review": attested by the findings file the agent registered
// with `pr-tree findings`, whose commits are cross-checked against the branch each time
// the state is computed.
import {
  countFindingsByDecision,
  listKeptCommitProblems,
} from "../findings.mjs"
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * Done when a findings file is accepted and each kept finding still has its commit on
 * the branch; failed when a commit is gone.
 * Facts: `kept`, `skipped`, `questions`, `base` and `head` (the reviewed diff), `note`,
 * and `problems` when it failed.
 * @param {import("../findings.mjs").FindingsStep} step
 * @returns {import("./stepOutcome.mjs").StepRule}
 */
export const evaluateFindingsStep =
  (step) =>
  ({ findings, git }) => {
    const accepted = findings[step]
    if (!accepted) return UNDECIDED
    const { findingsFile, acceptedAt } = accepted
    const problems = git
      ? listKeptCommitProblems(findingsFile, git.commits)
      : []
    return {
      state: problems.length ? "failed" : "done",
      at: acceptedAt,
      facts: {
        ...countFindingsByDecision(findingsFile),
        base: findingsFile.target.base,
        head: findingsFile.target.head,
        ...(findingsFile.note && { note: findingsFile.note }),
        ...(problems.length && { problems }),
      },
    }
  }
