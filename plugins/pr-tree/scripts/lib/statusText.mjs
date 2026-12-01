// @ts-check
// The state of a plan as plain English text, for the person, the orchestrator or the
// agent who runs a command: each leaf with its checklist, each step with its state, how
// it is proven and what was seen.

import { describeFindingsCounts } from "./findings.mjs"

/** @type {Record<import("./computeState.mjs").StepStateName, string>} */
const MARK_OF_STATE = {
  done: "[x]",
  running: "[>]",
  waiting: "[ ]",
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
    `${facts.commits} commit(s), ${facts.lines} added or modified lines${
      facts.movedLines ? `, of which ${facts.movedLines} moved` : ""
    } (target ${facts.target}, limit ${facts.limit}${
      facts.excluded.length ? `, without ${facts.excluded.join(", ")}` : ""
    })`,
  simplify: describeFindingsStep,
  review: describeFindingsStep,
  report: (/** @type {import("./steps/reportStep.mjs").ReportFacts} */ facts) =>
    `${facts.questions} question(s) for the developer, ${facts.diffLines} lines`,
}

/**
 * One line of a checklist: "[x] 4. Checks (checks): done, observed by command; 3
 * command(s) passed in 42 s".
 * @param {import("./computeState.mjs").StepState} step
 * @param {number} stepNumber its place in the catalog, from 1
 * @param {string} label
 */
export function describeStep(step, stepNumber, label) {
  const hasFacts = Object.keys(step.facts).length > 0
  return `${MARK_OF_STATE[step.state]} ${stepNumber}. ${label} (${step.id}): ${step.state}${
    step.state === "not-applicable"
      ? ""
      : `, ${step.level} by ${step.proof}${
          hasFacts
            ? `; ${WHAT_WAS_SEEN_OF_STEP[step.id](step.facts, step.state)}`
            : ""
        }`
  }`
}

/** @param {import("./computeState.mjs").LeafState} leaf */
function describeLaunch({ launch }) {
  if (launch.since === null) return "not launched"
  return launch.live
    ? `agent at work in slot ${launch.slot} since ${launch.since}`
    : `agent started ${launch.since}, reported`
}

/**
 * @param {import("./computeState.mjs").LeafState} leaf
 * @param {Record<string, string>} stepLabels per step id
 * @returns {string[]} the leaf's heading, then one line per step
 */
export const describeLeaf = (leaf, stepLabels) => [
  `Leaf ${leaf.id}: ${leaf.title} (${leaf.kind}, ${leaf.ticket}, lane ${leaf.lane}); ${
    leaf.lines.count === null
      ? `about ${leaf.lines.estimate} lines expected`
      : `${leaf.lines.count} lines`
  }, target ${leaf.lines.target}, limit ${leaf.lines.limit}; ${describeLaunch(leaf)}`,
  ...leaf.steps.map(
    (step, stepIndex) =>
      `  ${describeStep(step, stepIndex + 1, stepLabels[step.id])}`,
  ),
]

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
    ...state.leaves.flatMap((leaf) => ["", ...describeLeaf(leaf, stepLabels)]),
    "",
    "[x] done  [>] running  [ ] waiting  [!] failed   -  not applicable. An attested step rests on a file a model wrote; an observed one on what a script saw.",
  ].join("\n")
