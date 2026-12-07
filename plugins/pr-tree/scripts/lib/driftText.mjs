// @ts-check
// Where a leaf departs from the plan, as plain English text: one line per drift item,
// composed from its facts.
import { describeAcceptedSize } from "./countLeafLines.mjs"

/** @type {Record<import("./drift.mjs").DriftKind, (facts: any) => string>} */
const TEXT_OF_KIND = {
  "file-outside-plan": ({ paths }) =>
    `it changed ${paths.length} file(s) the plan gives to no leaf: ${paths.join(", ")}`,
  "file-of-another-leaf": ({ paths, ownerLeafIds }) =>
    `it changed ${paths.length} file(s) another leaf owns: ${paths
      .map(
        (/** @type {string} */ path, /** @type {number} */ pathIndex) =>
          `${path} (leaf ${ownerLeafIds[pathIndex]})`,
      )
      .join(", ")}`,
  "over-estimate": ({ lines, estimate }) =>
    `${lines} lines, over 1.5 times the ${estimate} the plan estimated`,
  "over-target": ({ lines, target, limit, reason }) =>
    `${lines} lines, over the target of ${target} and under the limit of ${limit}; ${
      reason === undefined
        ? "the agent gave no reason"
        : `the agent's reason: ${reason}`
    }`,
  "over-limit": ({
    lines,
    limit,
    acceptedLines,
    acceptedLineKind,
    acceptedWords,
  }) =>
    `${lines} lines, over the limit of ${limit}${
      acceptedWords === undefined
        ? ""
        : `; accepted by the developer up to ${describeAcceptedSize(acceptedLines, acceptedLineKind)}: "${acceptedWords}"`
    }`,
  "wrong-base": ({ base, expectedBases }) =>
    `its PR targets ${base}; it must target ${expectedBases.join(" or ")}`,
  "not-a-draft": () => "its PR was opened ready, not as a draft",
  "step-out-of-order": ({ skippedSteps, laterDoneStep }) =>
    `${laterDoneStep} is done while an earlier step is not: ${skippedSteps.join(", ")}`,
  "commit-format": ({
    commitPattern,
    subjectsOffPattern,
    forbiddenTrailers,
    subjectsWithForbiddenTrailer,
  }) =>
    [
      ...(subjectsOffPattern.length
        ? [
            `${subjectsOffPattern.length} commit subject(s) do not match ${commitPattern}: ${quoteEach(subjectsOffPattern)}`,
          ]
        : []),
      ...(subjectsWithForbiddenTrailer.length
        ? [
            `${subjectsWithForbiddenTrailer.length} commit(s) carry a forbidden trailer (${forbiddenTrailers.join(", ")}): ${quoteEach(subjectsWithForbiddenTrailer)}`,
          ]
        : []),
    ].join("; "),
  "changed-after-ready": () => "a push reached its PR after your review",
  "plan-changed": ({ changedFields, isNewLeaf }) =>
    isNewLeaf
      ? "the plan did not have this leaf when it was approved"
      : `its entry in the plan changed since the approval: ${changedFields.join(", ")}`,
  "stack-too-deep": ({ base, stackedLeafId }) =>
    `its PR targets ${base}, the branch of the leaf ${stackedLeafId}, which is itself stacked`,
}

/** @param {string[]} texts */
const quoteEach = (texts) => texts.map((text) => `"${text}"`).join(", ")

/**
 * @param {import("./drift.mjs").DriftItem} driftItem
 * @returns {string} "over-target: 320 lines, over the target of 300…"
 */
export const describeDriftItem = ({ kind, facts }) =>
  `${kind}: ${TEXT_OF_KIND[kind](facts)}`
