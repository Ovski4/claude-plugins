// @ts-check
// Where a leaf departs from the plan the developer approved: information for the
// developer and the orchestrator, which fails no step by itself. Pure.
// TODO: the kind "unplanned-pr" (a pull request of the story's branches that no leaf of
// the plan has) is missing: it needs the list of the repo's open pull requests, which
// GitHub is not asked for.
import { isDeepStrictEqual } from "node:util"
import { findStepOfChecklist, LEAF_STEPS } from "./stepCatalog.mjs"

/**
 * @typedef {"file-outside-plan" | "file-of-another-leaf" | "over-estimate" | "over-target" | "over-limit" | "wrong-base" | "not-a-draft" | "step-out-of-order" | "commit-format" | "changed-after-ready" | "plan-changed" | "stack-too-deep"} DriftKind
 * `file-outside-plan`: the leaf changed files no leaf of the plan owns. Facts: `paths`.
 * `file-of-another-leaf`: it changed files another leaf owns. Facts: `paths`, and
 * `ownerLeafIds`, the owner of each path in the same order.
 * The sizes below are weighted (countLeafLines.mjs), moved lines taken off.
 * `over-estimate`: within the target, its size is over 1.5 times the plan's estimate.
 * Facts: `lines`, `estimate`.
 * `over-target`: its size is between the target and the limit. Facts: `lines`, `target`,
 * `limit`, and `reason`, the agent's own, absent when its report gives none.
 * `over-limit`: its size is over the limit. Facts: `lines`, `limit`, and, when the
 * developer accepted that size, `acceptedLines`, `acceptedLineKind` ("weighted" or
 * "raw", how `acceptedLines` counts) and `acceptedWords`, their own words.
 * `wrong-base`: its pull request targets a branch it may not. Facts: `base`,
 * `expectedBases`.
 * `not-a-draft`: its pull request was opened ready. No fact.
 * `step-out-of-order`: a step of the agent is done while earlier ones were skipped.
 * Facts: `skippedSteps`, and `laterDoneStep`, the last step done after them.
 * `commit-format`: commits break the repo's rules. Facts: `commitPattern` and
 * `subjectsOffPattern`; `forbiddenTrailers`, those found, and
 * `subjectsWithForbiddenTrailer`.
 * `changed-after-ready`: a push reached the pull request after the developer's sign of
 * review (marked ready, or the label of the settings). No fact.
 * `plan-changed`: the leaf's entry differs from the approved plan. Facts:
 * `changedFields`, the fields of the leaf that differ; `isNewLeaf`, true for a leaf the
 * approved plan did not have.
 * `stack-too-deep`: its pull request targets the branch of a stacked leaf. Facts:
 * `base`, `stackedLeafId`.
 */
/**
 * @typedef {object} DriftItem
 * @property {string} leaf the leaf's id
 * @property {DriftKind} kind
 * @property {import("./steps/stepOutcome.mjs").StepFacts} facts
 */

// Over this many times its estimate, a leaf that stays within the target is reported.
const TIMES_OVER_ESTIMATE_REPORTED = 1.5

const AGENT_STEP_IDS = LEAF_STEPS.filter((step) => step.doneBy === "agent").map(
  (step) => step.id,
)

/**
 * @param {import("./computeState.mjs").StepState[]} steps a leaf's checklist
 * @returns {{ skippedSteps: string[], laterDoneStep: string } | null} the agent's steps
 *   that are not done while a later one is; null when the agent did them in order
 */
function findStepsOutOfOrder(steps) {
  const agentSteps = steps.filter(
    (step) =>
      AGENT_STEP_IDS.includes(step.id) && step.state !== "not-applicable",
  )
  const lastDoneIndex = agentSteps.findLastIndex(
    (step) => step.state === "done",
  )
  const skippedSteps = agentSteps
    .slice(0, Math.max(lastDoneIndex, 0))
    // Neither a failed step, which says so itself, nor a command that ran on an
    // earlier commit of the leaf, which is to run again, was skipped.
    .filter(
      (step) =>
        step.state !== "done" &&
        step.state !== "failed" &&
        !step.facts.commitsSince,
    )
    .map((step) => step.id)
  return skippedSteps.length
    ? { skippedSteps, laterDoneStep: agentSteps[lastDoneIndex].id }
    : null
}

/**
 * @param {import("./gitFacts.mjs").LeafCommit[]} commits the leaf's own
 * @param {{ commitPattern?: string, forbiddenTrailers?: string[] }} rules the options of
 *   the step "code" in the repo's settings
 * @returns {import("./steps/stepOutcome.mjs").StepFacts | null} null when no commit
 *   breaks a rule
 */
function findCommitsOffFormat(
  commits,
  { commitPattern, forbiddenTrailers = [] },
) {
  const subjectPattern = commitPattern ? new RegExp(commitPattern) : /^/
  const subjectsOffPattern = commits
    .filter(({ subject }) => !subjectPattern.test(subject))
    .map(({ subject }) => subject)
  /** @param {string} trailer "Co-Authored-By: Someone" */
  const findForbiddenKey = (trailer) =>
    forbiddenTrailers.find((forbiddenKey) =>
      trailer.toLowerCase().startsWith(`${forbiddenKey.toLowerCase()}:`),
    )
  const commitsWithForbiddenTrailer = commits.filter(({ trailers }) =>
    trailers.some(findForbiddenKey),
  )
  if (!subjectsOffPattern.length && !commitsWithForbiddenTrailer.length)
    return null
  return {
    ...(commitPattern !== undefined && { commitPattern }),
    subjectsOffPattern,
    forbiddenTrailers: forbiddenTrailers.filter((forbiddenKey) =>
      commitsWithForbiddenTrailer.some(({ trailers }) =>
        trailers.some((trailer) => findForbiddenKey(trailer) === forbiddenKey),
      ),
    ),
    subjectsWithForbiddenTrailer: commitsWithForbiddenTrailer.map(
      ({ subject }) => subject,
    ),
  }
}

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Leaf} facts.leaf
 * @param {import("./plan.mjs").Plan} facts.plan the plan as it is
 * @param {import("./plan.mjs").Plan | null} facts.approvedPlan the plan as the developer
 *   last approved it; null when it was never kept
 * @param {import("./leafFacts.mjs").LeafFacts} facts.leafFacts
 * @param {import("./computeState.mjs").LeafChecklist} facts.checklist the leaf's steps
 *   and size, as computed from the same facts
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {Record<string, string>} facts.stackedLeafOfBranch per branch of a stacked
 *   leaf, that leaf's id
 * @returns {DriftItem[]} at most one per kind
 */
export function findDriftOfLeaf({
  leaf,
  plan,
  approvedPlan,
  leafFacts,
  checklist,
  settings,
  stackedLeafOfBranch,
}) {
  /** @type {[DriftKind, import("./steps/stepOutcome.mjs").StepFacts | null | false][]} */
  const factsOfKinds = []
  /**
   * @param {string} stepId
   * @returns {any} the facts of the step, {} while nothing was seen for it
   */
  const factsOfStep = (stepId) =>
    findStepOfChecklist(checklist.steps, stepId).facts

  const ownedPaths = leaf.owns.map((owned) => owned.path)
  const ownerOfPath = Object.fromEntries(
    plan.leaves.flatMap((otherLeaf) =>
      otherLeaf.id === leaf.id
        ? []
        : otherLeaf.owns.map(({ path }) => [path, otherLeaf.id]),
    ),
  )
  const pathsNotOwned = (leafFacts.git?.changedFiles ?? [])
    .map((changedFile) => changedFile.path)
    .filter((changedPath) => !ownedPaths.includes(changedPath))
  const pathsOfOtherLeaves = pathsNotOwned.filter((changedPath) =>
    Object.hasOwn(ownerOfPath, changedPath),
  )
  const pathsOutsidePlan = pathsNotOwned.filter(
    (changedPath) => !Object.hasOwn(ownerOfPath, changedPath),
  )
  factsOfKinds.push(
    [
      "file-outside-plan",
      pathsOutsidePlan.length > 0 && { paths: pathsOutsidePlan },
    ],
    [
      "file-of-another-leaf",
      pathsOfOtherLeaves.length > 0 && {
        paths: pathsOfOtherLeaves,
        ownerLeafIds: pathsOfOtherLeaves.map(
          (changedPath) => ownerOfPath[changedPath],
        ),
      },
    ],
  )

  /** @type {import("./steps/code.mjs").CodeFacts | { zone?: undefined }} */
  const size = factsOfStep("code")
  // A size GitHub gave counts the excluded files: it is shown, not held against the plan.
  if (size.zone !== undefined && size.countedOn === "branch") {
    const lines = size.lines - size.movedLines
    const { lineTarget: target, lineLimit: limit } = plan.settings
    const reason = leafFacts.report?.report.overTarget
    factsOfKinds.push(
      [
        "over-estimate",
        size.zone === "within-target" &&
          lines > TIMES_OVER_ESTIMATE_REPORTED * leaf.estimateLines && {
            lines,
            estimate: leaf.estimateLines,
          },
      ],
      [
        "over-target",
        size.zone === "over-target" && {
          lines,
          target,
          limit,
          ...(reason !== undefined && { reason }),
        },
      ],
      [
        "over-limit",
        size.zone === "over-limit" && {
          lines,
          limit,
          ...(size.isWithinAcceptedSize && {
            acceptedLines: size.acceptedLines,
            acceptedLineKind: size.acceptedLineKind,
            acceptedWords: size.acceptedWords,
          }),
        },
      ],
    )
  }

  /** @type {Partial<import("./steps/pr.mjs").PrStepFacts>} */
  const pullRequest = factsOfStep("pr")
  if (pullRequest.base !== undefined && pullRequest.expectedBases) {
    const { base, expectedBases } = pullRequest
    factsOfKinds.push(
      ["wrong-base", !expectedBases.includes(base) && { base, expectedBases }],
      ["not-a-draft", pullRequest.wasOpenedAsDraft === false && {}],
      [
        "stack-too-deep",
        Object.hasOwn(stackedLeafOfBranch, base) && {
          base,
          stackedLeafId: stackedLeafOfBranch[base],
        },
      ],
    )
  }
  factsOfKinds.push(
    ["step-out-of-order", findStepsOutOfOrder(checklist.steps)],
    [
      "commit-format",
      findCommitsOffFormat(
        leafFacts.git?.commits ?? [],
        /** @type {Parameters<typeof findCommitsOffFormat>[1]} */ (
          settings.steps.code ?? {}
        ),
      ),
    ],
    [
      "changed-after-ready",
      factsOfStep("developer-review").wasPushedAfterReview === true && {},
    ],
  )

  if (approvedPlan) {
    const approvedLeaf = /** @type {Record<string, unknown> | undefined} */ (
      approvedPlan.leaves.find((leafThen) => leafThen.id === leaf.id)
    )
    const leafFields = /** @type {Record<string, unknown>} */ (leaf)
    const changedFields = approvedLeaf
      ? [
          ...new Set([
            ...Object.keys(leafFields),
            ...Object.keys(approvedLeaf),
          ]),
        ].filter(
          (field) =>
            !isDeepStrictEqual(
              leafFields[field] ?? null,
              approvedLeaf[field] ?? null,
            ),
        )
      : []
    factsOfKinds.push([
      "plan-changed",
      (!approvedLeaf || changedFields.length > 0) && {
        changedFields,
        isNewLeaf: !approvedLeaf,
      },
    ])
  }

  return factsOfKinds.flatMap(([kind, facts]) =>
    facts ? [{ leaf: leaf.id, kind, facts }] : [],
  )
}
