// @ts-check
// The state of a plan as plain English text, for the person, the orchestrator or the
// agent who runs a command: what waits for the developer, then each target branch with
// its leaves, each leaf with its status, its checklist and where it departs from the
// plan, each step with its state, how it is proven and what was seen.

import {
  describeAcceptedSize,
  describeWeightedLines,
} from "./countLeafLines.mjs"
import { describeDriftItem } from "./driftText.mjs"
import { describePlanChange } from "./planChange.mjs"
import { describeFindingsCounts } from "./findings.mjs"
import { INTEGRATION_STEPS } from "./integrationSteps.mjs"
import { findStepOfChecklist } from "./stepCatalog.mjs"

/** @type {Record<import("./computeState.mjs").StepStateName, string>} */
const MARK_OF_STATE = {
  done: "[x]",
  running: "[>]",
  waiting: "[ ]",
  yours: "[@]",
  cancelled: "[~]",
  failed: "[!]",
  "not-applicable": " - ",
}

/**
 * What was seen for a step, composed from its facts. Each step's facts are those its
 * module declares.
 * @typedef {(facts: any, state: import("./computeState.mjs").StepStateName) => string} DescribeWhatWasSeen
 */

/**
 * @param {import("./runs.mjs").CommandRunFacts & Partial<import("./steps/commandRunStep.mjs").RunOnLastCommitFacts>} facts
 * @param {import("./computeState.mjs").StepStateName} state
 */
function describeCommandStep(facts, state) {
  if (state === "failed") return `failed: ${facts.failedCommand}`
  if (state === "waiting")
    return facts.commitsSince
      ? `to run again: ${facts.commitsSince} commit(s) since the last run`
      : "no command ran: every one was skipped, which is not a pass"
  return `${facts.commands.length} command(s) passed in ${Math.round(facts.seconds)} s${
    facts.skippedCommands.length
      ? `, ${facts.skippedCommands.length} skipped`
      : ""
  }`
}

/** @param {import("./steps/findingsStep.mjs").FindingsStepFacts} facts */
const describeFindingsStep = (facts) =>
  facts.problems
    ? facts.problems.join("; ")
    : `${describeFindingsCounts(facts)}; commits cross-checked on the branch`

/**
 * @param {Pick<import("./steps/pr.mjs").PrStepFacts, "prState" | "isDraft">} facts
 * @returns {string} "draft", "ready", "merged" or "closed without being merged"
 */
export const describePullRequestState = ({ prState, isDraft }) =>
  prState === "open"
    ? isDraft
      ? "draft"
      : "ready"
    : prState === "merged"
      ? "merged"
      : "closed without being merged"

/**
 * @param {import("./steps/pr.mjs").PrStepFacts} facts
 * @param {import("./computeState.mjs").StepStateName} state
 */
function describePr(facts, state) {
  const pullRequest = `#${facts.number} ${describePullRequestState(facts)}, into ${facts.base}`
  const whatIsWrong = [
    ...(facts.expectedBases.includes(facts.base)
      ? []
      : [`it must target ${facts.expectedBases.join(" or ")}`]),
    ...(facts.wasOpenedAsDraft ? [] : ["it was not opened as a draft"]),
    ...(facts.isSelfReviewRequired && facts.selfReviews === 0
      ? ["its author has not reviewed it"]
      : []),
  ]
  return state === "done"
    ? `${pullRequest}; ${facts.selfReviews} self-review(s), ${facts.resolvedThreads} thread(s) resolved, ${facts.openThreadUrls.length} open`
    : [pullRequest, ...whatIsWrong].join("; ")
}

/**
 * @param {import("./steps/developerReview.mjs").DeveloperReviewFacts} facts
 * @param {import("./computeState.mjs").StepStateName} state
 */
function describeDeveloperReview(facts, state) {
  const label = facts.reviewedLabel ?? null
  const giveSign =
    label === null ? "mark it ready" : `put the label "${label}" on it`
  if (facts.wasPushedAfterReview)
    return `a push reached the PR after your review: ${label === null ? "make it a draft and mark it ready again" : `take the label "${label}" off and put it on again`} once reviewed`
  if (state === "done")
    return `${
      facts.reviewedAt
        ? `${label === null ? "marked ready" : `labelled "${label}"`} ${facts.reviewedAt}`
        : label === null
          ? "merged without having been marked ready"
          : facts.isReviewed
            ? `labelled "${label}"`
            : `merged without the label "${label}"`
    }${facts.isLastPushKnown ? "" : "; pushes after that could not be read"}`
  const whereItStands =
    label !== null
      ? `the PR has no label "${label}"`
      : facts.isDraft
        ? "the PR is a draft"
        : "the PR was opened ready, which is no review: make it a draft"
  return state === "yours"
    ? `${whereItStands}; the agent reported: review it on GitHub and ${giveSign}`
    : whereItStands
}

/**
 * @param {import("./steps/ci.mjs").CiFacts} facts
 * @param {import("./computeState.mjs").StepStateName} state
 */
const describeCi = (facts, state) =>
  state === "waiting"
    ? "no check on the PR's last commit yet"
    : [
        ...(facts.failed.length ? [`failed: ${facts.failed.join(", ")}`] : []),
        ...(facts.cancelled.length
          ? [
              `cancelled: ${facts.cancelled.join(", ")}${state === "cancelled" ? " (nothing failed: to run again)" : ""}`,
            ]
          : []),
        ...(facts.running.length
          ? [`running: ${facts.running.join(", ")}`]
          : []),
        `${facts.passed.length} passed, ${facts.skipped.length} skipped`,
      ].join("; ")

/**
 * @param {import("./steps/code.mjs").CodeFacts} facts
 * @returns {string} "; over the limit, accepted by the developer up to 442 lines: …";
 *   "" when the developer accepted no size
 */
const describeSizeAcceptance = ({
  acceptedLines,
  acceptedLineKind,
  acceptedWords,
  isWithinAcceptedSize,
}) => {
  if (acceptedWords === undefined) return ""
  const acceptedSize = describeAcceptedSize(
    Number(acceptedLines),
    acceptedLineKind,
  )
  return isWithinAcceptedSize
    ? `; over the limit, accepted by the developer up to ${acceptedSize}: "${acceptedWords}"`
    : `; grown past the ${acceptedSize} the developer accepted`
}

/** @type {Record<string, DescribeWhatWasSeen>} */
const WHAT_WAS_SEEN_OF_STEP = {
  setup: describeCommandStep,
  checks: describeCommandStep,
  smoke: describeCommandStep,
  "captures-before": (
    /** @type {import("./steps/capturesBefore.mjs").CapturesBeforeFacts} */ facts,
  ) =>
    `${facts.captures.length} capture(s), taken before the first changed file`,
  code: (/** @type {import("./steps/code.mjs").CodeFacts} */ facts) =>
    `${facts.commits} commit(s), ${describeWeightedLines(
      {
        count: facts.lines,
        rawCount: facts.rawLines,
        weightedShares: facts.weightedShares,
      },
      "added or modified lines",
    )}${
      facts.movedLines ? `, of which ${facts.movedLines} moved` : ""
    } (target ${facts.target}, limit ${facts.limit}${
      facts.excluded.length ? `, without ${facts.excluded.join(", ")}` : ""
    })${describeSizeAcceptance(facts)}`,
  simplify: describeFindingsStep,
  review: describeFindingsStep,
  report: (/** @type {import("./steps/reportStep.mjs").ReportFacts} */ facts) =>
    `${facts.questions} question(s) for the developer, ${facts.diffLines} lines`,
  "orchestrator-check": (
    /** @type {import("./steps/orchestratorCheck.mjs").OrchestratorCheckFacts} */ facts,
    /** @type {import("./computeState.mjs").StepStateName} */ state,
  ) =>
    [
      `report and ${facts.riskyDiffsRead} risky diff(s) read, ${facts.drawingDepartures} departure(s) from the design, at ${facts.head.slice(0, 9)}`,
      ...(state === "done"
        ? []
        : ["commits reached the PR since: to check again"]),
      ...(facts.note ? [facts.note] : []),
    ].join("; "),
  pr: describePr,
  "captures-pr": (
    /** @type {import("./steps/capturesPr.mjs").CapturesPrFacts} */ facts,
  ) =>
    [
      `${facts.images} image(s) in the PR's description`,
      ...(facts.isRegressionProofRequired
        ? [
            facts.regressionPairs === undefined
              ? "the regression proof the plan asks for is not in the report"
              : `${facts.regressionPairs} before / after pair(s), ${facts.differingPixels} differing pixel(s), as the agent says`,
          ]
        : []),
    ].join("; "),
  ci: describeCi,
  "developer-review": describeDeveloperReview,
  merged: (
    /** @type {import("./steps/merged.mjs").MergedFacts} */ facts,
    state,
  ) =>
    state === "done"
      ? `merged ${facts.mergedAt}`
      : state === "yours"
        ? "can be merged now"
        : [
            ...(facts.waitsForLeaves.length
              ? [`waits for the leaves ${facts.waitsForLeaves.join(", ")}`]
              : []),
            ...(facts.waitsForNewBase
              ? ["its PR still targets the branch of the leaf it is stacked on"]
              : []),
            "not merged",
          ].join("; "),
}

/**
 * What was seen for each step of a feature branch.
 * @type {Record<string, DescribeWhatWasSeen>}
 */
const WHAT_WAS_SEEN_OF_INTEGRATION_STEP = {
  "leaves-merged": (
    /** @type {import("./integrationSteps.mjs").LeavesMergedFacts} */ facts,
  ) => `${facts.merged} / ${facts.total}`,
  pr: (
    /** @type {import("./integrationSteps.mjs").IntegrationPrFacts} */ facts,
  ) =>
    `#${facts.number} ${describePullRequestState(facts)}, into ${facts.base}${
      facts.base === facts.mainBranch
        ? ""
        : `; it must target ${facts.mainBranch}`
    }`,
  ci: describeCi,
  merged: (/** @type {{ mergedAt: string }} */ facts) =>
    `merged ${facts.mergedAt}`,
}

/**
 * One line of a checklist: "[x] 4. Checks (checks): done, observed by command; 3
 * command(s) passed in 42 s".
 * @param {import("./computeState.mjs").StepState} step
 * @param {number} stepNumber its place in the catalog, from 1
 * @param {string} label
 * @param {Record<string, DescribeWhatWasSeen>} [whatWasSeenOfStep] per step id of the
 *   checklist the step belongs to; a leaf's when absent
 */
export function describeStep(
  step,
  stepNumber,
  label,
  whatWasSeenOfStep = WHAT_WAS_SEEN_OF_STEP,
) {
  const hasFacts = Object.keys(step.facts).length > 0
  return `${MARK_OF_STATE[step.state]} ${stepNumber}. ${label} (${step.id}): ${step.state}${
    step.state === "not-applicable"
      ? ""
      : `, ${step.level} by ${step.proof}${
          hasFacts
            ? `; ${whatWasSeenOfStep[step.id](step.facts, step.state)}`
            : ""
        }`
  }`
}

/** @param {import("./computeState.mjs").LeafChecklist} leaf */
function describeLaunch({ launch }) {
  if (launch.since === null) return "not launched"
  return launch.live
    ? `agent at work in slot ${launch.slot} since ${launch.since}`
    : `agent started ${launch.since}, reported`
}

/**
 * @param {import("./computeState.mjs").LeafChecklist} leaf
 * @param {Record<string, string>} stepLabels per step id
 * @returns {string[]} the leaf's heading, then one line per step
 */
export const describeLeaf = (leaf, stepLabels) => [
  `Leaf ${leaf.id}: ${leaf.title} (${leaf.kind}, ${leaf.ticket}, lane ${leaf.lane}); ${
    leaf.lines.count === null
      ? `about ${leaf.lines.estimate} lines expected`
      : describeWeightedLines(leaf.lines)
  }, target ${leaf.lines.target}, limit ${leaf.lines.limit}; ${describeLaunch(leaf)}`,
  ...leaf.steps.map(
    (step, stepIndex) =>
      `  ${describeStep(step, stepIndex + 1, stepLabels[step.id])}`,
  ),
]

/**
 * @param {import("./computeState.mjs").LeafState} leaf
 * @returns {string} "to-review", "blocked: needs 4.1, 4.3", "cancelled, in the
 *   developer's words: « Covered by the story NC-1672. »"
 */
const describeLeafStatus = (leaf) =>
  leaf.cancellation
    ? `cancelled, in the developer's words: « ${leaf.cancellation.reason} »`
    : leaf.status === "blocked"
      ? `blocked: needs ${leaf.needs
          .filter((need) => !need.met)
          .map((need) => need.leaf)
          .join(", ")}`
      : leaf.status

/** @param {number} leafCount */
const describeLeafCount = (leafCount) =>
  `${leafCount} ${leafCount === 1 ? "leaf" : "leaves"}`

/**
 * @param {import("./computeState.mjs").Group} group
 * @returns {string[]} the branch's heading, then, for a feature branch, one line per
 *   step of its own checklist
 */
const describeGroup = (group) => [
  `${
    group.kind === "main"
      ? `To ${group.branch}`
      : `Feature branch ${group.branch} (${group.ticket})`
  }: ${describeLeafCount(group.leaves.length)}`,
  ...(group.integration?.steps ?? []).map(
    (step, stepIndex) =>
      `  ${describeStep(step, stepIndex + 1, findStepOfChecklist(INTEGRATION_STEPS, step.id).label.en, WHAT_WAS_SEEN_OF_INTEGRATION_STEP)}`,
  ),
]

/**
 * @param {string[]} options those of a question
 * @returns {string} "0: Yes; 1: No, 12"
 */
const describeOptions = (options) =>
  options.map((option, position) => `${position}: ${option}`).join("; ")

/**
 * @param {import("./developerQueue.mjs").QueueItem} item
 * @returns {string} what the developer does, before what tells its weight
 */
function describeMoveOfQueueItem(item) {
  switch (item.type) {
    case "decide": {
      const { id, text, options } =
        /** @type {NonNullable<typeof item.planQuestion>} */ (item.planQuestion)
      return `decide the plan's question ${id}: ${text} (${describeOptions(options)})`
    }
    case "approve":
      return "approve the plan: in the page, or in the chat with your authorization in your own words"
    case "answer": {
      const { id, leaf, text, options } =
        /** @type {NonNullable<typeof item.question>} */ (item.question)
      return `answer the question ${id} of the leaf ${leaf}: ${text} (${describeOptions(options)})`
    }
    case "pick-wave": {
      const { freeSlots, leaves } =
        /** @type {NonNullable<typeof item.wave>} */ (item.wave)
      return `pick the leaves to launch, ${freeSlots} at most: ${leaves.join(", ")}`
    }
    case "ci-failed": {
      const { id } = /** @type {{ id: string }} */ (item.node)
      return `ask for changes on the leaf ${id}: its CI failed on its last commit, it cannot be merged as it is: #${item.prNumber} ${item.url}`
    }
    default: {
      const node = /** @type {NonNullable<typeof item.node>} */ (item.node)
      return `${item.type} ${
        node.kind === "leaf"
          ? `the leaf ${node.id}`
          : `the feature branch ${node.branch}`
      }: #${item.prNumber} ${item.url}`
    }
  }
}

/**
 * @param {import("./developerQueue.mjs").QueueItem} item
 * @param {Record<string, string>} stepLabels per step id
 * @returns {string} "review the leaf 4.2: #2105 https://…; quick, 80 lines; 4.3 waits
 *   for it", "merge the leaf 2: #2102 https://…; steps not done: Code and tests, CI of
 *   the PR"
 */
const describeQueueItem = (item, stepLabels) =>
  [
    describeMoveOfQueueItem(item),
    ...(item.stepsNotDone?.length
      ? [
          `steps not done: ${item.stepsNotDone
            .map((stepId) => stepLabels[stepId])
            .join(", ")}`,
        ]
      : []),
    ...(item.isQuick ? [`quick, ${item.lines} lines`] : []),
    ...(item.unblocks.length
      ? [`${item.unblocks.join(", ")} wait(s) for it`]
      : []),
  ].join("; ")

/**
 * @param {import("./computeState.mjs").State} state
 * @param {Record<string, string>} stepLabels per step id
 * @returns {string}
 */
export const describeState = (state, stepLabels) =>
  [
    `${state.story.key}: ${state.story.title}; plan ${
      state.plan.approvedAt === null
        ? "not approved yet"
        : state.plan.changedSinceApproval
          ? `changed since its approval on ${state.plan.approvedAt}: a draft again`
          : `approved on ${state.plan.approvedAt}`
    }; tool ${state.plan.tool}`,
    ...(state.plan.change
      ? [
          `Changed since that approval, and waiting for yours: ${describePlanChange(state.plan.change).join("; ")}`,
        ]
      : []),
    `${describeLeafCount(state.counts.leaves)}: ${state.counts.merged} merged, ${state.counts.cancelled ? `${state.counts.cancelled} cancelled, ` : ""}${state.counts.running} with an agent at work, ${state.counts.yours} waiting for you; ${state.slots.taken} of ${state.slots.total} slot(s) taken; ${state.drift.length} drift(s) from the plan`,
    ...(state.developerQueue.length
      ? [
          "",
          "Your move, in this order:",
          ...state.developerQueue.map(
            (item, itemIndex) =>
              `  ${itemIndex + 1}. ${describeQueueItem(item, stepLabels)}`,
          ),
        ]
      : []),
    ...state.groups.flatMap((group) => [
      "",
      ...describeGroup(group),
      ...group.leaves.flatMap((leaf) => {
        const [heading, ...stepLines] = describeLeaf(leaf, stepLabels)
        return [
          "",
          `${heading}; status ${describeLeafStatus(leaf)}`,
          // The steps of a leaf the developer gave up are no longer anyone's to do.
          ...(leaf.cancellation ? [] : stepLines),
          ...state.drift
            .filter((driftItem) => driftItem.leaf === leaf.id)
            .map((driftItem) => `  Drift, ${describeDriftItem(driftItem)}`),
        ]
      }),
    ]),
    "",
    ...(state.sources.github.error === null
      ? []
      : [
          `GitHub could not be read: ${state.sources.github.error}. ${
            state.sources.github.readAt === null
              ? "Nothing is known of the pull requests"
              : `What is shown of the pull requests was read ${state.sources.github.readAt}`
          }; next try ${state.sources.github.retryAt}.`,
          "",
        ]),
    "[x] done  [>] running  [ ] waiting  [@] yours  [~] cancelled, to run again  [!] failed   -  not applicable. An attested step rests on a file a model wrote; an observed one on what a script saw.",
  ].join("\n")
