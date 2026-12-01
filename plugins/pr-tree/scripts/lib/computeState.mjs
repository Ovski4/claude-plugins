// @ts-check
// The state of a plan: for each leaf, its checklist with the state and the facts of
// each step. Pure: facts in, state out. Everything that shows a leaf or decides on it
// reads this state: `status` for a person or an orchestrator, `gate` for the agent.
// TODO: the state stops short of what the spec describes. Missing, with what brings
// each: the leaves grouped by target branch, the leaf's status word and the drift from
// the plan (the Follow view); the queues of the developer and of the orchestrator (the
// inbox and the questions).
import { findApprovalState } from "./approval.mjs"
import { measureLeaf } from "./countLeafLines.mjs"
import { findLeafPlace } from "./leafPlace.mjs"
import {
  isSelfReviewRequired,
  LEAF_STEPS,
  listStepsOfLeaf,
} from "./stepCatalog.mjs"
import { evaluateCapturesBefore } from "./steps/capturesBefore.mjs"
import { evaluateCapturesPr } from "./steps/capturesPr.mjs"
import { evaluateCi } from "./steps/ci.mjs"
import { evaluateCode } from "./steps/code.mjs"
import { evaluateRunOnLastCommit } from "./steps/commandRunStep.mjs"
import { evaluateDeveloperReview } from "./steps/developerReview.mjs"
import { evaluateFindingsStep } from "./steps/findingsStep.mjs"
import { evaluateMerged } from "./steps/merged.mjs"
import { evaluatePr } from "./steps/pr.mjs"
import { evaluateReport } from "./steps/reportStep.mjs"
import { evaluateSetup } from "./steps/setup.mjs"
import { hasStartMarker } from "./runs.mjs"
import { UNDECIDED } from "./steps/stepOutcome.mjs"
import {
  findTargetBranchOfEachLeaf,
  findTargetBranches,
} from "./targetBranches.mjs"

/**
 * @typedef {"done" | "running" | "waiting" | "yours" | "cancelled" | "failed" | "not-applicable"} StepStateName
 * `done`: the proof is there. `running`: being done now. `waiting`: not yet, nothing
 * wrong. `yours`: the developer's move. `cancelled`: stopped with no failure, to run
 * again. `failed`: the proof says no. `not-applicable`: the leaf has no such step.
 */
/**
 * @typedef {object} StepState
 * @property {string} id
 * @property {StepStateName} state
 * @property {import("./stepCatalog.mjs").ProofKind} proof
 * @property {import("./stepCatalog.mjs").ProofLevel} level
 * @property {string | null} at when it reached its state
 * @property {import("./steps/stepOutcome.mjs").StepFacts} facts
 */
/**
 * @typedef {object} LeafState
 * @property {string} id
 * @property {string} title
 * @property {string} ticket
 * @property {import("./stepCatalog.mjs").LeafKind} kind
 * @property {string} lane
 * @property {{ count: number | null, estimate: number, target: number, limit: number }} lines
 *   `count`: the leaf's size as measured, null before it has a branch
 * @property {StepState[]} steps the whole catalog, in order
 * @property {{ live: boolean, slot: number | null, since: string | null }} launch `live`:
 *   an agent is at work on the leaf; `since`: when its last agent was started
 */
/**
 * @typedef {object} State
 * @property {{ key: string, title: string }} story
 * @property {string} generatedAt
 * @property {{ status: "draft" | "approved", approvedAt: string | null, changedSinceApproval: boolean, tool: string }} plan
 *   `approved`: the plan is the one the developer approved. `approvedAt`: the day of its
 *   last approval. `changedSinceApproval`: it was approved, then changed, so it is a
 *   draft again and no new agent may be started
 * @property {{ github: import("./githubCache.mjs").SourceHealth }} sources how far
 *   what the state says of each outside source can be trusted
 * @property {LeafState[]} leaves
 */

/**
 * The rule of each step that has one.
 * TODO: orchestrator-check is read from a file the orchestrator registers with the
 * command `check`: until it exists, the step waits.
 * @type {Record<string, import("./steps/stepOutcome.mjs").StepRule>}
 */
const RULE_OF_STEP = {
  setup: evaluateSetup,
  "captures-before": evaluateCapturesBefore,
  code: evaluateCode,
  checks: evaluateRunOnLastCommit("checks"),
  smoke: evaluateRunOnLastCommit("smoke"),
  simplify: evaluateFindingsStep("simplify"),
  review: evaluateFindingsStep("review"),
  pr: evaluatePr,
  "captures-pr": evaluateCapturesPr,
  report: evaluateReport,
  ci: evaluateCi,
  "developer-review": evaluateDeveloperReview,
  merged: evaluateMerged,
}

/**
 * @param {import("./plan.mjs").Leaf} leaf
 * @param {import("./leafFacts.mjs").LeafFacts} leafFacts
 * @param {import("./plan.mjs").PlanSettings} planSettings
 * @param {import("./settings.mjs").Settings} settings
 * @param {import("./leafPlace.mjs").LeafPlace} place where the leaf stands among the
 *   leaves of its plan
 * @returns {LeafState}
 */
export function computeLeafState(
  leaf,
  leafFacts,
  planSettings,
  settings,
  place,
) {
  const lastLaunch = leafFacts.launches.at(-1)
  // TODO: a launch the orchestrator ended, and a follow-up launched after a report,
  // are not told apart yet: they come with the command `launch`.
  const isLaunchLive = lastLaunch !== undefined && leafFacts.report === null
  const excludedGlobs = settings.lineCap.excluded
  const size = leafFacts.git
    ? measureLeaf(
        leafFacts.git.changedFiles,
        leafFacts.declaredMovedLines,
        excludedGlobs,
        planSettings,
      )
    : null
  const applicableSteps = listStepsOfLeaf(leaf, settings.steps)
  const context = {
    leaf,
    planSettings,
    excludedGlobs,
    isLaunchLive,
    place,
    isSelfReviewRequired: isSelfReviewRequired(settings.steps),
    size,
    stepIds: applicableSteps.map((step) => step.id),
  }
  // The rules run in checklist order: each is told what the earlier ones decided.
  /** @type {Record<string, import("./steps/stepOutcome.mjs").StepOutcome>} */
  const outcomeOfStep = {}
  for (const { id } of applicableSteps)
    outcomeOfStep[id] = (RULE_OF_STEP[id] ?? (() => UNDECIDED))(leafFacts, {
      ...context,
      stateOfEarlierSteps: Object.fromEntries(
        Object.entries(outcomeOfStep).map(([stepId, { state }]) => [
          stepId,
          state,
        ]),
      ),
    })
  const firstAgentStepNotDone = applicableSteps.find(
    (step) =>
      step.doneBy === "agent" && outcomeOfStep[step.id].state !== "done",
  )
  const steps = LEAF_STEPS.map(({ id, proof, level }) => {
    const outcome = outcomeOfStep[id]
    if (!outcome)
      return {
        id,
        state: /** @type {const} */ ("not-applicable"),
        proof,
        level,
        at: null,
        facts: {},
      }
    // A step its own rule leaves undecided is running when an agent is at work and the
    // step is the first one of the agent that is not done, or the agent marked its start.
    const isRunningByDefault =
      isLaunchLive &&
      (id === firstAgentStepNotDone?.id || hasStartMarker(leafFacts.runs, id))
    return {
      id,
      state:
        outcome.state ??
        /** @type {StepStateName} */ (
          isRunningByDefault ? "running" : "waiting"
        ),
      proof,
      level,
      at: outcome.at,
      facts: outcome.facts,
    }
  })
  return {
    id: leaf.id,
    title: leaf.title,
    ticket: leaf.ticket,
    kind: leaf.kind,
    lane: leaf.lane,
    lines: {
      count: size?.lines ?? null,
      estimate: leaf.estimateLines,
      target: planSettings.lineTarget,
      limit: planSettings.lineLimit,
    },
    steps,
    launch: {
      live: isLaunchLive,
      slot: lastLaunch?.slot ?? null,
      since: lastLaunch?.at ?? null,
    },
  }
}

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {Record<string, import("./leafFacts.mjs").LeafFacts>} facts.factsOfLeaves per leaf id
 * @param {import("./githubCache.mjs").SourceHealth} facts.githubHealth
 * @param {string} facts.now ISO 8601 in UTC
 * @returns {State}
 */
export function computeState({
  plan,
  settings,
  factsOfLeaves,
  githubHealth,
  now,
}) {
  const approvalState = findApprovalState(plan)
  const targetOfLeaf = findTargetBranchOfEachLeaf(
    findTargetBranches(plan, settings),
  )
  const launchesOfPlan = Object.values(factsOfLeaves).flatMap(
    (leafFacts) => leafFacts.launches,
  )
  const mergedLeafIds = plan.leaves
    .map((leaf) => leaf.id)
    .filter((leafId) => factsOfLeaves[leafId].pr?.state === "merged")
  return {
    story: plan.story,
    generatedAt: now,
    plan: {
      status: approvalState === "approved" ? "approved" : "draft",
      approvedAt: plan.approval?.at ?? null,
      changedSinceApproval: approvalState === "changed-since-approval",
      tool: plan.settings.tool,
    },
    sources: { github: githubHealth },
    leaves: plan.leaves.map((leaf) =>
      computeLeafState(
        leaf,
        factsOfLeaves[leaf.id],
        plan.settings,
        settings,
        findLeafPlace({
          leaf,
          plan,
          settings,
          targetOfLeaf,
          launchesOfPlan,
          mergedLeafIds,
        }),
      ),
    ),
  }
}
