// @ts-check
// The open pull requests of a plan that are not the developer's move, each with what it
// waits for: the page lists them under the developer's queue, so that every open pull
// request is told there and none has to be looked for in the tree. Pure.
import { findStepOfChecklist } from "./stepCatalog.mjs"
import { CI_STATES_THAT_HOLD_THE_MERGE } from "./steps/ci.mjs"

/**
 * @typedef {"agent-at-work" | "review-comment-answer" | "follow-up-launch" | "answer-apply" | "orchestrator-check" | "ci-failed" | "ci-running" | "ci-rerun" | "leaf-merge" | "retarget"} ReasonPullRequestWaits
 * Why an open pull request is not ready for the developer.
 * `agent-at-work`: an agent is at work on its leaf, on a first run or on a follow-up.
 * `review-comment-answer`: the developer wrote in one of its review threads, and the
 * orchestrator has neither answered nor marked the comment handled.
 * `follow-up-launch`: the developer asked for changes on its leaf in the page, and the
 * orchestrator has not launched the agent that makes them.
 * `answer-apply`: the developer answered every question of its leaf, and the
 * orchestrator has not acted on an answer yet.
 * `orchestrator-check`: its agent reported, and the orchestrator has not checked the
 * pull request at its last commit.
 * The reasons that follow hold the merge of a pull request the developer reviewed, or of
 * a feature branch's:
 * `ci-failed`: a check of its last commit failed; told of a feature branch's pull
 * request, the developer's queue telling a leaf's.
 * `ci-running`: a check of its last commit is running.
 * `ci-rerun`: a check of its last commit was cancelled, and the orchestrator starts the
 * run again.
 * `leaf-merge`: a leaf it needs, or a leaf of the feature branch, is not merged.
 * `retarget`: the leaf it is stacked on is merged, and the orchestrator has not made it
 * target the leaf's own target branch.
 */
/**
 * @typedef {object} PullRequestWait
 * @property {ReasonPullRequestWaits} reason
 * @property {string | null} since when it started to wait for that, ISO 8601; null when
 *   nothing dates it
 * @property {string[]} [leaves] for `leaf-merge`: the leaves not merged
 */
/**
 * @typedef {object} WaitToldByStatus what stands for a reason when none of
 *   ReasonPullRequestWaits fits: the status of the leaf, or of the feature branch, says
 *   where the pull request stands
 * @property {"other"} reason
 * @property {null} since nothing dates it
 */
/**
 * @typedef {{ node: { kind: "leaf", id: string } | { kind: "integration", branch: string }, prNumber: number, url: string } & (PullRequestWait | WaitToldByStatus)} PullRequestWaitingOnOthers
 * An open pull request no item of the developer's queue is about. `node`: the leaf it
 * belongs to, or the feature branch it takes to the main branch. `reason`: the first
 * that fits, in the order of ReasonPullRequestWaits.
 */
/**
 * @typedef {object} FactsOfWhatDeveloperAsked
 * @property {import("./reviewComments.mjs").ReviewCommentToHandle[]} reviewCommentsToHandle
 *   the developer's review comments the orchestrator has not handled
 * @property {import("./inbox.mjs").InboxItem[]} inboxItems the items of the plan's
 *   inbox the orchestrator has not acted on yet
 */

/**
 * What the developer asked on a leaf's pull request that the orchestrator has not acted
 * on yet: while it waits, the pull request is about to be answered or changed, and its
 * review and its merge are not the developer's move.
 * @param {string} leafId
 * @param {FactsOfWhatDeveloperAsked} facts
 * @returns {PullRequestWait | null} their oldest review comment that waits, else their
 *   request for changes; null when they asked nothing that waits
 */
export function findWhatDeveloperAskedThatWaits(
  leafId,
  { reviewCommentsToHandle, inboxItems },
) {
  const [oldestCommentDate] = reviewCommentsToHandle
    .flatMap((reviewComment) =>
      reviewComment.leaf === leafId ? [reviewComment.comment.writtenAt] : [],
    )
    .sort()
  if (oldestCommentDate !== undefined)
    return { reason: "review-comment-answer", since: oldestCommentDate }
  // One at most: the inbox refuses a second request on a leaf while one waits.
  const changesRequested = inboxItems.find(
    (item) => item.type === "changes-requested" && item.leaf === leafId,
  )
  return changesRequested
    ? { reason: "follow-up-launch", since: changesRequested.at }
    : null
}

/**
 * The reason each state of the step "ci" that holds the merge gives.
 * @type {Record<string, ReasonPullRequestWaits>}
 */
const REASON_OF_CI_STATE = {
  // Only a feature branch's pull request is told so: a leaf's reviewed pull request
  // whose CI failed is a card of the developer's queue, or waits for an earlier reason.
  failed: "ci-failed",
  running: "ci-running",
  cancelled: "ci-rerun",
}

/**
 * @param {import("./computeState.mjs").StepState[]} steps the checklist of the leaf, or
 *   of the feature branch
 * @param {import("./githubFacts.mjs").PrFacts} pr
 * @returns {PullRequestWait | null} what the CI of its last commit holds the merge for;
 *   null when it holds nothing
 */
function findWaitOfCi(steps, pr) {
  const { state } = findStepOfChecklist(steps, "ci")
  if (!CI_STATES_THAT_HOLD_THE_MERGE.includes(state)) return null
  const reason = REASON_OF_CI_STATE[state]
  // The checks of the last commit started with the push that brought it.
  return { reason, since: reason === "ci-running" ? pr.lastPushedAt : null }
}

/**
 * @param {string[]} leavesNotMerged
 * @returns {PullRequestWait | null}
 */
const findWaitOfLeavesNotMerged = (leavesNotMerged) =>
  leavesNotMerged.length
    ? { reason: "leaf-merge", since: null, leaves: leavesNotMerged }
    : null

/** @type {WaitToldByStatus} */
const TOLD_BY_STATUS = { reason: "other", since: null }

/**
 * A pull request that waits for several things is told the one that leaves it the
 * farthest from the developer's review or merge. An agent at work is changing it now,
 * so whatever else is known of it is about to be out of date. Then what the developer
 * asked themselves, which will change it again. Then the orchestrator's check, which
 * may ask for changes as well. Then, once it is reviewed, what holds its merge.
 * @param {import("./computeState.mjs").LeafState} leaf one whose pull request is open
 * @param {FactsOfWhatDeveloperAsked & { orchestratorQueue: import("./orchestratorQueue.mjs").OrchestratorItem[] }} facts
 *   `orchestratorQueue`: its `check-report` items are the reports to check
 * @returns {PullRequestWait | WaitToldByStatus}
 */
function findWaitOfLeaf(leaf, { orchestratorQueue, ...facts }) {
  const pr = /** @type {import("./githubFacts.mjs").PrFacts} */ (leaf.pr)
  if (leaf.launch.live)
    return {
      reason: "agent-at-work",
      // An agent at work was started.
      since: /** @type {string} */ (leaf.launch.since),
    }
  const askedByDeveloper = findWhatDeveloperAskedThatWaits(leaf.id, facts)
  if (askedByDeveloper) return askedByDeveloper
  // A question still open is the developer's to answer: the queue tells the leaf then.
  const [firstAnswerDate] = leaf.questions
    .flatMap((question) =>
      question.status === "answered"
        ? [question.answer?.at ?? question.askedAt]
        : [],
    )
    .sort()
  if (firstAnswerDate !== undefined)
    return { reason: "answer-apply", since: firstAnswerDate }
  const isCheckWaiting = orchestratorQueue.some(
    (item) => item.type === "check-report" && item.leaf === leaf.id,
  )
  if (isCheckWaiting)
    return {
      reason: "orchestrator-check",
      // The commits to check came with the last push; a pull request whose pushes
      // GitHub does not date waits since its agent reported: a check is asked for
      // once the report is accepted, which dates the step.
      since:
        pr.lastPushedAt ??
        /** @type {string} */ (findStepOfChecklist(leaf.steps, "report").at),
    }
  if (findStepOfChecklist(leaf.steps, "developer-review").state !== "done")
    return TOLD_BY_STATUS
  const { waitsForLeaves, waitsForNewBase } =
    /** @type {import("./steps/merged.mjs").MergedFacts} */ (
      findStepOfChecklist(leaf.steps, "merged").facts
    )
  // Its CI is about this pull request alone, the leaves it needs are not.
  return (
    findWaitOfCi(leaf.steps, pr) ??
    findWaitOfLeavesNotMerged(waitsForLeaves) ??
    (waitsForNewBase ? { reason: "retarget", since: null } : TOLD_BY_STATUS)
  )
}

/**
 * @param {import("./computeState.mjs").Group} group
 * @param {import("./computeState.mjs").StepState[]} steps the feature branch's
 * @param {import("./githubFacts.mjs").PrFacts} pr the one that takes it to the main
 *   branch
 * @returns {PullRequestWait | WaitToldByStatus}
 */
function findWaitOfIntegration(group, steps, pr) {
  const leavesNotMerged = group.leaves
    .filter((leaf) => leaf.status !== "merged")
    .map((leaf) => leaf.id)
  return (
    findWaitOfLeavesNotMerged(leavesNotMerged) ??
    findWaitOfCi(steps, pr) ??
    TOLD_BY_STATUS
  )
}

/**
 * @param {object} facts
 * @param {import("./computeState.mjs").Group[]} facts.groups
 * @param {import("./developerQueue.mjs").QueueItem[]} facts.developerQueue what waits
 *   for the developer: a pull request it tells is left out
 * @param {import("./orchestratorQueue.mjs").OrchestratorItem[]} facts.orchestratorQueue
 * @param {import("./reviewComments.mjs").ReviewCommentToHandle[]} facts.reviewCommentsToHandle
 * @param {import("./inbox.mjs").InboxItem[]} facts.inboxItems those not acted on yet
 * @returns {PullRequestWaitingOnOthers[]} in the plan's order, the pull request of a
 *   feature branch after those of its leaves
 */
export function listPullRequestsWaitingOnOthers({
  groups,
  developerQueue,
  ...factsOfWaits
}) {
  const nodesOfDeveloperQueue = developerQueue.map(({ node }) =>
    JSON.stringify(node),
  )
  /** @param {PullRequestWaitingOnOthers["node"]} node */
  const isToldByDeveloperQueue = (node) =>
    nodesOfDeveloperQueue.includes(JSON.stringify(node))
  /** @type {PullRequestWaitingOnOthers[]} */
  const pullRequests = []
  for (const group of groups) {
    for (const leaf of group.leaves) {
      const node = /** @type {const} */ ({ kind: "leaf", id: leaf.id })
      if (leaf.pr?.state !== "open" || isToldByDeveloperQueue(node)) continue
      pullRequests.push({
        node,
        prNumber: leaf.pr.number,
        url: leaf.pr.url,
        ...findWaitOfLeaf(leaf, factsOfWaits),
      })
    }
    const integrationPr = group.integration?.pr
    const node = /** @type {const} */ ({
      kind: "integration",
      branch: group.branch,
    })
    if (
      group.integration &&
      integrationPr?.state === "open" &&
      !isToldByDeveloperQueue(node)
    )
      // The review threads of such a pull request are not read, and no agent works
      // on a feature branch: only what holds its merge is told. Its leaves come
      // before its CI: each leaf merged brings it commits its CI checks again.
      pullRequests.push({
        node,
        prNumber: integrationPr.number,
        url: integrationPr.url,
        ...findWaitOfIntegration(group, group.integration.steps, integrationPr),
      })
  }
  return pullRequests
}
