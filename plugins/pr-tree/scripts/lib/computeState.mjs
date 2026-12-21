// @ts-check
// The state of a plan: its leaves grouped by the branch their pull requests target, each
// with its checklist, its status and where it departs from the plan; and what waits for
// the developer. Pure: facts in, state out. Everything that shows a leaf or decides on
// it reads this state: `status` for a person or an orchestrator, `gate` for the agent.
// TODO: the state stops short of what the spec describes. Missing, with what brings
// each: what Jira says (the reading of Jira); the review of the plan.
import { findApprovalState, hashPlan } from "./approval.mjs"
import { measureLeaf } from "./countLeafLines.mjs"
import { buildDeveloperQueue } from "./developerQueue.mjs"
import { findDriftOfLeaf } from "./drift.mjs"
import { computeIntegrationSteps } from "./integrationSteps.mjs"
import { findBranchOfLaunchedLeaf, isLaunchLive } from "./launches.mjs"
import { findLeafPlace } from "./leafPlace.mjs"
import { findLeafStatus } from "./leafStatus.mjs"
import { buildOrchestratorQueue } from "./orchestratorQueue.mjs"
import { doesApprovalCoverLeaf, findPlanChange } from "./planChange.mjs"
import {
  findWhatDeveloperAskedThatWaits,
  listPullRequestsWaitingOnOthers,
} from "./pullRequestsWaitingOnOthers.mjs"
import { findWhoQuestionsWaitFor } from "./questions.mjs"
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
import { evaluateOrchestratorCheck } from "./steps/orchestratorCheck.mjs"
import { evaluateReport } from "./steps/reportStep.mjs"
import { evaluateSetup } from "./steps/setup.mjs"
import { hasStartMarker } from "./runs.mjs"
import { UNDECIDED } from "./steps/stepOutcome.mjs"
import {
  buildLeafBranchName,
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
 * @typedef {object} LeafChecklist a leaf with its steps, as its own facts decide them
 * @property {string} id
 * @property {string} title
 * @property {string} ticket
 * @property {import("./stepCatalog.mjs").LeafKind} kind
 * @property {string} lane
 * @property {({ count: number, rawCount: number, weightedShares: import("./countLeafLines.mjs").WeightedShare[], countedOn: "branch" | "pr" } | { count: null, rawCount: null, weightedShares: [], countedOn: null }) & { estimate: number, target: number, limit: number }} lines
 *   `count`: the leaf's weighted size as measured, null before it has a branch.
 *   `rawCount`: the same lines each counted 1. `weightedShares`: those counted with a
 *   weight other than 1
 * @property {StepState[]} steps the whole catalog, in order
 * @property {import("./questions.mjs").Question[]} questions what its reports asked
 *   the developer, oldest first
 * @property {"developer" | "orchestrator" | null} questionsWaitFor whose move its
 *   questions wait for: the developer's while one is open, else the orchestrator's
 *   while an answer is not applied; null when none waits
 * @property {{ live: boolean, slot: number | null, since: string | null, branch: string | null, base: string | null, worktree: string | null }} launch
 *   `live`: an agent is at work on the leaf. The rest is of its last launch, null for a
 *   leaf never launched: `since`, when its agent was started; `branch`, the leaf's own;
 *   `base`, the ref the branch was created from; `worktree`, its folder
 */
/**
 * @typedef {object} LeafInPlan what the other leaves of the plan add to a leaf's checklist
 * @property {import("./leafStatus.mjs").LeafStatus} status
 * @property {import("./githubFacts.mjs").PrFacts | null} pr its pull request as GitHub
 *   last said; null without one
 * @property {{ leaf: string, met: boolean }[]} needs each leaf it needs; `met`: that
 *   leaf is merged, or the developer gave it up, or it is the leaf it is stacked on and
 *   its pull request is open
 * @property {string | null} stackedOn the leaf whose open pull request it is stacked on
 * @property {{ reason: string, at: string } | null} cancellation why the developer gave
 *   the leaf up, in their words, and when; null for a leaf that is not cancelled
 */
/** @typedef {LeafChecklist & LeafInPlan} LeafState */
/**
 * @typedef {object} Group the leaves whose pull requests target one branch
 * @property {"main" | "feature"} kind `feature`: a branch that gathers its leaves, then
 *   goes to the main branch through one pull request. `main`: the main branch itself
 * @property {string} branch
 * @property {string | null} ticket the ticket a feature branch is named after
 * @property {{ pr: import("./githubFacts.mjs").PrFacts | null, steps: StepState[] } | null} integration
 *   the feature branch's own checklist and the pull request that takes it to the main
 *   branch; null for the main branch
 * @property {LeafState[]} leaves in the plan's order
 */
/**
 * @typedef {object} WaitingInInbox what the inbox holds that the orchestrator has not
 *   acted on yet: what the developer gave already, and is not asked for again
 * @property {boolean} isPlanChangeWaiting a correction, a setting or an answer of the
 *   plan: the plan is about to change
 * @property {string[]} planQuestionsAnswered the questions of the plan the developer
 *   answered
 * @property {boolean} isApprovalWaiting an approval of the plan as it is
 * @property {string[]} leavesWithChangesRequested the leaves the developer asked
 *   changes on
 * @property {string[]} leavesOfWavePicked the leaves the developer picked to launch,
 *   in the order picked; empty when no pick waits
 */

/**
 * @param {import("./inbox.mjs").InboxItem[]} inboxItems those not acted on yet
 * @param {string} planHash the hash of the plan as it is
 * @returns {WaitingInInbox}
 */
function summarizeWaitingInInbox(inboxItems, planHash) {
  /** @param {import("./inbox.mjs").InboxType[]} types */
  const listOfTypes = (...types) =>
    inboxItems.filter((item) => types.includes(item.type))
  return {
    isPlanChangeWaiting:
      listOfTypes("plan-correction", "plan-setting", "plan-answer").length > 0,
    planQuestionsAnswered: listOfTypes("plan-answer").map(
      (item) => /** @type {string} */ (item.question),
    ),
    // An approval of an earlier version of the plan stands for nothing.
    isApprovalWaiting: listOfTypes("plan-approved").some(
      (item) => item.planHash === planHash,
    ),
    leavesWithChangesRequested: listOfTypes("changes-requested").map(
      (item) => /** @type {string} */ (item.leaf),
    ),
    leavesOfWavePicked: listOfTypes("wave-picked").flatMap(
      (item) => /** @type {string[]} */ (item.leaves),
    ),
  }
}

/**
 * @typedef {object} State
 * @property {{ key: string, title: string }} story
 * @property {string} generatedAt
 * @property {{ hash: string, status: "draft" | "approved", approvedAt: string | null, changedSinceApproval: boolean, change: import("./planChange.mjs").PlanChange | null, tool: string }} plan
 *   `hash`: what names this version of the plan, its approval left aside: a page drawn
 *   from another version is out of date. `approved`: the plan is the one the developer
 *   approved. `approvedAt`: the day of its
 *   last approval. `changedSinceApproval`: it was approved, then changed, so it is a
 *   draft again, and only a leaf the change does not touch may be started. `change`: how it then differs from
 *   the plan the developer approved; null for a plan that is approved as it is or was
 *   never approved, and when no copy of the approved plan was kept
 * @property {{ github: import("./githubCache.mjs").SourceHealth }} sources how far
 *   what the state says of each outside source can be trusted
 * @property {Group[]} groups feature branches first, the main branch last
 * @property {import("./developerQueue.mjs").QueueItem[]} developerQueue what waits for
 *   the developer, in the order to do it
 * @property {import("./pullRequestsWaitingOnOthers.mjs").PullRequestWaitingOnOthers[]} pullRequestsWaitingOnOthers
 *   the open pull requests no item of `developerQueue` is about, each with what it
 *   waits for: with `developerQueue`, every open pull request of the plan is told
 * @property {import("./orchestratorQueue.mjs").OrchestratorItem[]} orchestratorQueue
 *   what waits for the orchestrator, in the order to do it
 * @property {WaitingInInbox} waitingInInbox what the developer decided and the
 *   orchestrator has not acted on yet
 * @property {import("./drift.mjs").DriftItem[]} drift where the leaves depart from the
 *   approved plan
 * @property {{ leaves: number, merged: number, cancelled: number, running: number, yours: number }} counts
 *   `running`: the leaves whose status is "running". `yours`: the leaves an item of
 *   `developerQueue` is about: those that wait for the developer's answer, review or
 *   merge, or for their request for changes on a reviewed pull request whose CI failed
 * @property {{ taken: number, total: number }} slots `taken`: the agents at work, each
 *   holding a slot until its launch ends. `total`: how many agents may work at the
 *   same time, as the developer's preferences say now
 */

/**
 * The rule of each step.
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
  "orchestrator-check": evaluateOrchestratorCheck,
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
 * @param {boolean} [hasDeveloperRequestWaiting] whether a review comment of the
 *   developer, or their request for changes, waits for the orchestrator on the leaf's
 *   pull request; false by default, for the agent's commands, which read neither
 * @returns {LeafChecklist}
 */
export function computeLeafChecklist(
  leaf,
  leafFacts,
  planSettings,
  settings,
  place,
  hasDeveloperRequestWaiting = false,
) {
  const lastLaunch = leafFacts.launches.at(-1)
  const excludedGlobs = settings.lineCap.excluded
  const size = measureLeaf(leafFacts, settings.lineCap, planSettings)
  const applicableSteps = listStepsOfLeaf(leaf, settings.steps)
  const contextWithoutLaunchLiveness = {
    leaf,
    planSettings,
    excludedGlobs,
    place,
    isSelfReviewRequired: isSelfReviewRequired(settings.steps),
    selfReviewMarker: settings.github.selfReviewMarker,
    reviewedLabel: settings.github.reviewedLabel,
    size,
    stepIds: applicableSteps.map((step) => step.id),
  }
  const questionsWaitFor = findWhoQuestionsWaitFor(leafFacts.questions)
  const isLive = isLaunchLive(lastLaunch, {
    reportAcceptedAt: leafFacts.report?.acceptedAt ?? null,
    hasReportStep: contextWithoutLaunchLiveness.stepIds.includes("report"),
    isPrMerged: leafFacts.pr?.state === "merged",
    // The rule of the step `pr` reads neither the launch nor the earlier steps.
    isPrStepDone:
      evaluatePr(leafFacts, {
        ...contextWithoutLaunchLiveness,
        isLaunchLive: false,
        isFollowUpLive: false,
        hasQuestionWaiting: false,
        hasDeveloperRequestWaiting: false,
        stateOfEarlierSteps: {},
      }).state === "done",
  })
  const context = {
    ...contextWithoutLaunchLiveness,
    isLaunchLive: isLive,
    isFollowUpLive: isLive && lastLaunch?.kind === "follow-up",
    hasQuestionWaiting: questionsWaitFor !== null,
    hasDeveloperRequestWaiting,
  }
  // The rules run in checklist order: each is told what the earlier ones decided.
  /** @type {Record<string, import("./steps/stepOutcome.mjs").StepOutcome>} */
  const outcomeOfStep = {}
  for (const { id } of applicableSteps)
    outcomeOfStep[id] = RULE_OF_STEP[id](leafFacts, {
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
      isLive &&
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
      ...(size
        ? {
            count: size.lines,
            rawCount: size.rawLines,
            weightedShares: size.weightedShares,
            countedOn: size.countedOn,
          }
        : { count: null, rawCount: null, weightedShares: [], countedOn: null }),
      estimate: leaf.estimateLines,
      target: planSettings.lineTarget,
      limit: planSettings.lineLimit,
    },
    questions: leafFacts.questions,
    questionsWaitFor,
    steps,
    launch: {
      live: isLive,
      slot: lastLaunch?.slot ?? null,
      since: lastLaunch?.at ?? null,
      branch: lastLaunch?.branch ?? null,
      base: lastLaunch?.base ?? null,
      worktree: lastLaunch?.worktree ?? null,
    },
  }
}

/**
 * @param {State} state
 * @returns {LeafState[]} every leaf of the plan, group after group
 */
export const listLeavesOfState = (state) =>
  state.groups.flatMap((group) => group.leaves)

/**
 * @param {State} state
 * @param {string} leafId a leaf of the state's plan
 * @returns {LeafState}
 */
export const findLeafState = (state, leafId) =>
  /** @type {LeafState} */ (
    listLeavesOfState(state).find((leaf) => leaf.id === leafId)
  )

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {import("./plan.mjs").Plan | null} facts.approvedPlan the plan as the developer
 *   last approved it; null when no approval kept it
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {Record<string, import("./leafFacts.mjs").LeafFacts>} facts.factsOfLeaves per leaf id
 * @param {Record<string, import("./integrationSteps.mjs").FeatureBranchFacts>} facts.factsOfFeatureBranches
 *   per feature branch of the plan
 * @param {import("./githubCache.mjs").SourceHealth} facts.githubHealth
 * @param {import("./inbox.mjs").InboxItem[]} facts.inboxItems the items of the plan's
 *   inbox the orchestrator has not acted on yet
 * @param {Record<string, import("./orchestratorQueueOfBranches.mjs").LeftInClone>} facts.leftInCloneOfLeaves
 *   per leaf id
 * @param {import("./reviewComments.mjs").ReviewCommentToHandle[]} [facts.reviewCommentsToHandle]
 *   the developer's review comments the orchestrator has not handled; none by default
 * @param {number} facts.agentsAtATime how many agents may work at the same time
 * @param {import("./cancelledLeaves.mjs").LeafCancellation[]} [facts.leafCancellations]
 *   the leaves the developer gave up; none by default
 * @param {import("./planRender.mjs").PlanRender | null} facts.render the last render of
 *   the plan; null when it never was
 * @param {string} facts.now ISO 8601 in UTC
 * @returns {State}
 */
export function computeState({
  plan,
  approvedPlan,
  settings,
  factsOfLeaves,
  factsOfFeatureBranches,
  githubHealth,
  inboxItems,
  leftInCloneOfLeaves,
  reviewCommentsToHandle = [],
  leafCancellations = [],
  agentsAtATime,
  render,
  now,
}) {
  const approvalState = findApprovalState(plan)
  const targetBranches = findTargetBranches(plan, settings)
  const targetOfLeaf = findTargetBranchOfEachLeaf(targetBranches)
  const launchesOfPlan = Object.values(factsOfLeaves).flatMap(
    (leafFacts) => leafFacts.launches,
  )
  /** @param {string} leafId */
  const prStateOf = (leafId) => factsOfLeaves[leafId]?.pr?.state
  const mergedLeafIds = plan.leaves
    .map((leaf) => leaf.id)
    .filter((leafId) => prStateOf(leafId) === "merged")
  const cancelledLeafIds = leafCancellations.map(
    (cancellation) => cancellation.leaf,
  )
  const stackedLeafOfBranch = Object.fromEntries(
    plan.leaves
      .filter((leaf) => leaf.stackedOn !== undefined)
      .map((leaf) => [
        findBranchOfLaunchedLeaf(launchesOfPlan, leaf.id) ??
          buildLeafBranchName(leaf, plan.story, settings),
        leaf.id,
      ]),
  )

  /**
   * @param {import("./plan.mjs").Leaf} leaf
   * @returns {LeafState}
   */
  const computeLeafState = (leaf) => {
    const leafFacts = factsOfLeaves[leaf.id]
    const checklist = computeLeafChecklist(
      leaf,
      leafFacts,
      plan.settings,
      settings,
      findLeafPlace({
        leaf,
        plan,
        settings,
        targetOfLeaf,
        launchesOfPlan,
        mergedLeafIds,
        cancelledLeafIds,
      }),
      findWhatDeveloperAskedThatWaits(leaf.id, {
        reviewCommentsToHandle,
        inboxItems,
      }) !== null,
    )
    const needs = leaf.needs.map((neededLeafId) => ({
      leaf: neededLeafId,
      met:
        mergedLeafIds.includes(neededLeafId) ||
        cancelledLeafIds.includes(neededLeafId) ||
        (neededLeafId === leaf.stackedOn && prStateOf(neededLeafId) === "open"),
    }))
    const cancellation = leafCancellations.find((each) => each.leaf === leaf.id)
    return {
      ...checklist,
      status: findLeafStatus({
        steps: checklist.steps,
        launch: checklist.launch,
        needs,
        isCancelled: cancellation !== undefined,
        isCoveredByApproval: doesApprovalCoverLeaf({
          plan,
          approvedPlan,
          leafId: leaf.id,
        }),
        questionsWaitFor: checklist.questionsWaitFor,
      }),
      pr: leafFacts.pr,
      needs,
      stackedOn: leaf.stackedOn ?? null,
      cancellation: cancellation
        ? { reason: cancellation.reason, at: cancellation.at }
        : null,
    }
  }

  const groups = targetBranches.map((targetBranch) => {
    const leaves = plan.leaves
      .filter((leaf) => targetBranch.leafIds.includes(leaf.id))
      .map(computeLeafState)
    // A leaf the developer gave up will never be merged: the branch does not wait for it.
    const leavesToMerge = leaves.filter((leaf) => leaf.status !== "cancelled")
    const featureBranch = factsOfFeatureBranches[targetBranch.branch]
    const isMainBranch = targetBranch.reason === "main"
    return {
      kind: isMainBranch
        ? /** @type {const} */ ("main")
        : /** @type {const} */ ("feature"),
      branch: targetBranch.branch,
      ticket: targetBranch.ticket,
      integration: isMainBranch
        ? null
        : {
            pr: featureBranch.pr,
            steps: computeIntegrationSteps({
              featureBranch,
              mainBranch: settings.mainBranch,
              leaves: {
                merged: leavesToMerge.filter((leaf) => leaf.status === "merged")
                  .length,
                total: leavesToMerge.length,
              },
            }),
          },
      leaves,
    }
  })
  const leaves = groups.flatMap((group) => group.leaves)
  // A leaf the developer gave up asks nothing of anyone: neither queue looks at it,
  // and what it left undone is no drift.
  const groupsOfPursuedLeaves = groups.map((group) => ({
    ...group,
    leaves: group.leaves.filter((leaf) => leaf.status !== "cancelled"),
  }))
  const slots = {
    taken: leaves.filter((leaf) => leaf.launch.live).length,
    total: agentsAtATime,
  }
  /** @param {import("./leafStatus.mjs").LeafStatus[]} statuses */
  const countLeavesWithStatus = (...statuses) =>
    leaves.filter((leaf) => statuses.includes(leaf.status)).length
  const planHash = hashPlan(plan)
  const waitingInInbox = summarizeWaitingInInbox(inboxItems, planHash)
  const orchestratorQueue = buildOrchestratorQueue({
    story: plan.story.key,
    plan: { hash: planHash, isApproved: approvalState === "approved" },
    groups: groupsOfPursuedLeaves,
    usesOfLeaves: Object.fromEntries(
      plan.leaves.map((leaf) => [leaf.id, leaf.uses]),
    ),
    inboxItems,
    factsOfLeaves,
    leftInCloneOfLeaves,
    reviewCommentsToHandle,
    slots,
    mainBranch: settings.mainBranch,
    openPrProcedure: settings.tools[plan.settings.tool]?.openPr ?? null,
    now,
  })
  const developerQueue = buildDeveloperQueue({
    groups: groupsOfPursuedLeaves,
    plan,
    canPlanBeApproved:
      approvalState !== "approved" &&
      render?.planHash === planHash &&
      render.problems.length === 0,
    waitingInInbox,
    // What the orchestrator has to offer is what the developer has to pick.
    waveToOffer: orchestratorQueue.find((item) => item.type === "offer-wave")
      ?.wave,
  })
  return {
    story: plan.story,
    generatedAt: now,
    plan: {
      hash: planHash,
      status: approvalState === "approved" ? "approved" : "draft",
      approvedAt: plan.approval?.at ?? null,
      changedSinceApproval: approvalState === "changed-since-approval",
      change:
        approvalState === "changed-since-approval" && approvedPlan
          ? findPlanChange(approvedPlan, plan)
          : null,
      tool: plan.settings.tool,
    },
    sources: { github: githubHealth },
    groups,
    developerQueue,
    pullRequestsWaitingOnOthers: listPullRequestsWaitingOnOthers({
      groups: groupsOfPursuedLeaves,
      developerQueue,
      orchestratorQueue,
      reviewCommentsToHandle,
      inboxItems,
    }),
    orchestratorQueue,
    waitingInInbox,
    drift: leaves
      .filter((leafState) => leafState.status !== "cancelled")
      .flatMap((leafState) =>
        findDriftOfLeaf({
          leaf: /** @type {import("./plan.mjs").Leaf} */ (
            plan.leaves.find((leaf) => leaf.id === leafState.id)
          ),
          plan,
          approvedPlan,
          leafFacts: factsOfLeaves[leafState.id],
          checklist: leafState,
          settings,
          stackedLeafOfBranch,
        }),
      ),
    counts: {
      leaves: leaves.length,
      merged: countLeavesWithStatus("merged"),
      cancelled: countLeavesWithStatus("cancelled"),
      running: countLeavesWithStatus("running"),
      yours: new Set(
        developerQueue.flatMap(({ node }) =>
          node?.kind === "leaf" ? [node.id] : [],
        ),
      ).size,
    },
    slots,
  }
}
