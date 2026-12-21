// @ts-check
// What waits for the orchestrator, in the order to do it, each item with what to run:
// what `pr-tree next` prints. Pure.
// TODO: missing, with what brings each: `review-plan` and `respond-review` (the review
// of the plan by a fresh agent); `run-held-back`; `lockfile-uncovered` and
// `unlinked-thread` (the steps `ci` and `pr` do not tell them yet); `update-stacked`;
// `sync-jira` (the reading of Jira); `retrospective`.
import { listItemsOfBranches } from "./orchestratorQueueOfBranches.mjs"
import { describeAnswer } from "./describeAnswer.mjs"
import { HOWS_APPLIED } from "./questions.mjs"
import { AGENT_COMMENT_MARKER } from "./reviewComments.mjs"
import { findStepOfChecklist } from "./stepCatalog.mjs"

/**
 * @typedef {"apply-correction" | "approve-plan" | "apply-answer" | "review-comment" | "check-report" | "rerun-ci" | "launch-follow-up" | "launch" | "offer-wave" | "open-integration-pr" | "integration-ci-failed" | "integration-conflicts" | "cleanup" | "stalled" | "retarget"} OrchestratorItemType
 * `apply-correction`: the developer asked to change the plan. `approve-plan`: they
 * approved it. `apply-answer`: they answered a leaf's question. `review-comment`: they
 * wrote in the review threads of a leaf's open pull request, answers to the
 * orchestrator's questions there or requests of their own; one item holds every
 * comment of the pull request that waits. `check-report`: an
 * agent reported and nobody checked its work. `rerun-ci`: a check of the last commit of a
 * pull request was cancelled, and no agent is at work on it. `launch-follow-up`: the developer asked for changes on a leaf they read.
 * `launch`: they picked a leaf to launch and a slot is free. `offer-wave`: a slot is
 * free, leaves can be launched and none is picked. `open-integration-pr`: every leaf of
 * a feature branch is merged and the branch has no pull request.
 * `integration-ci-failed`: a check of the last commit of a feature branch's open pull
 * request failed. `integration-conflicts`: that pull request conflicts with the main
 * branch. `cleanup`: a merged
 * leaf still has its worktree or its branch in this clone. `stalled`: an agent at work
 * left no trace for a while. `retarget`: a stacked pull request still targets the
 * branch of a leaf that is merged.
 */
/**
 * @typedef {object} OrchestratorItem
 * @property {OrchestratorItemType} type
 * @property {string | null} leaf the leaf it is about; null when it is about the plan or
 *   a feature branch
 * @property {string} reason why it waits, in one line
 * @property {string} action what the orchestrator does, with the commands to run
 * @property {WaveToOffer} [wave] for `offer-wave`: what the developer picks from
 * @property {import("./reviewComments.mjs").ReviewCommentToHandle[]} [reviewComments]
 *   for `review-comment`: every comment of the developer that waits on the leaf's pull
 *   request, each with its thread and what was written before it there
 */
/**
 * @typedef {object} WaveToOffer
 * @property {string[]} leaves the leaves that can be launched now, in the plan's order
 * @property {number} freeSlots how many of them can be launched together
 * @property {string[]} proposed the first of them, in the plan's order, up to the free
 *   slots, leaving out a leaf that uses an exclusive resource an agent at work or an
 *   earlier proposed leaf holds: a pick `pr-tree launch` takes as it is
 */

// The order of the spec's § 11.1: the plan first, then what holds an agent's work or
// the developer's review back.
export const ORCHESTRATOR_ITEM_TYPES = /** @type {OrchestratorItemType[]} */ ([
  "apply-correction",
  "approve-plan",
  "apply-answer",
  "review-comment",
  "check-report",
  "rerun-ci",
  "launch-follow-up",
  "launch",
  "offer-wave",
  "open-integration-pr",
  "integration-ci-failed",
  "integration-conflicts",
  "cleanup",
  "stalled",
  "retarget",
])

// Enough of a commit's id to find it in a pull request's page.
const SHORT_COMMIT_LENGTH = 7

// The inbox types that ask for a change of plan.json, which only the orchestrator writes.
const TYPES_THAT_CHANGE_THE_PLAN = [
  "plan-correction",
  "plan-setting",
  "plan-answer",
]

/**
 * @param {import("./inbox.mjs").InboxItem} item one that changes the plan
 * @returns {string} what the developer asked, in one line
 */
function describeChangeOfPlan(item) {
  if (item.type === "plan-setting")
    return `the developer set ${item.setting} to ${JSON.stringify(item.value)}`
  if (item.type === "plan-answer")
    return `the developer answered the plan's question ${item.question}: ${[
      item.option !== undefined && `option ${item.option}, from 0`,
      item.words !== undefined && `« ${item.words} »`,
    ]
      .filter(Boolean)
      .join(", ")}`
  return `the developer corrects ${item.leaf === undefined ? "the plan" : `the leaf ${item.leaf}`}: « ${item.words} »`
}

/**
 * @typedef {object} FactsOfOrchestratorQueue
 * @property {string} story the story's key, as the commands take it
 * @property {{ hash: string, isApproved: boolean }} plan the hash of the plan as it is,
 *   and whether it is the plan the developer approved
 * @property {import("./computeState.mjs").Group[]} groups
 * @property {Record<string, string[]>} usesOfLeaves per leaf id, the exclusive
 *   resources it uses
 * @property {import("./inbox.mjs").InboxItem[]} inboxItems the items of the plan's
 *   inbox the orchestrator has not acted on yet
 * @property {Record<string, import("./leafFacts.mjs").LeafFacts>} factsOfLeaves per leaf id
 * @property {Record<string, import("./orchestratorQueueOfBranches.mjs").LeftInClone>} leftInCloneOfLeaves
 *   per leaf id
 * @property {import("./reviewComments.mjs").ReviewCommentToHandle[]} reviewCommentsToHandle
 *   the developer's review comments the orchestrator has not handled
 * @property {{ taken: number, total: number }} slots the agents at work, and how many
 *   the plan lets work together
 * @property {string} mainBranch the branch the feature branches go to
 * @property {string | null} openPrProcedure the plan's tool's procedure to open a pull
 *   request, as the settings name it; null when they name none
 * @property {string} now ISO 8601 in UTC
 */

/**
 * @param {FactsOfOrchestratorQueue} facts
 * @returns {OrchestratorItem[]} by type, in the order to do them; within a type, the
 *   inbox's order, then the plan's
 */
export function buildOrchestratorQueue(facts) {
  const { story, plan, groups, inboxItems, reviewCommentsToHandle } = facts
  const items = listItemsOfBranches(facts)
  /** @type {Map<number, import("./reviewComments.mjs").ReviewCommentToHandle[]>} */
  const reviewCommentsOfPr = new Map()
  for (const reviewComment of reviewCommentsToHandle)
    reviewCommentsOfPr.set(reviewComment.pr, [
      ...(reviewCommentsOfPr.get(reviewComment.pr) ?? []),
      reviewComment,
    ])
  for (const reviewComments of reviewCommentsOfPr.values())
    items.push(buildReviewCommentItem(story, reviewComments))
  for (const item of inboxItems) {
    if (TYPES_THAT_CHANGE_THE_PLAN.includes(item.type))
      items.push({
        type: "apply-correction",
        leaf: item.leaf ?? null,
        reason: describeChangeOfPlan(item),
        action: `change plan.json, then: pr-tree plan render ${story}${item.leaf === undefined ? "" : ` --corrected ${item.leaf}`}; pr-tree inbox done ${story} ${item.id}`,
      })
    if (item.type === "plan-approved") {
      // An approval stands for the plan the developer read: `plan approve` refuses
      // another one, and a plan approved already needs none.
      const isOfPlanAsItIs = item.planHash === plan.hash && !plan.isApproved
      items.push({
        type: "approve-plan",
        leaf: null,
        reason: isOfPlanAsItIs
          ? "the developer approved the plan"
          : plan.isApproved
            ? "the developer's approval in the inbox is of a plan that is approved already"
            : "the developer approved the plan, which changed since",
        action: isOfPlanAsItIs
          ? `pr-tree plan approve ${story} --inbox ${item.id}`
          : `pr-tree inbox done ${story} ${item.id}${plan.isApproved ? "" : "; then ask the developer to read the plan as it is and approve it again"}`,
      })
    }
  }
  for (const group of groups) {
    for (const leaf of group.leaves) {
      /** @param {string} stepId */
      const stateOfStep = (stepId) =>
        findStepOfChecklist(leaf.steps, stepId).state
      for (const question of leaf.questions)
        if (question.status === "answered")
          items.push({
            type: "apply-answer",
            leaf: leaf.id,
            // A questions.json changed by hand may mark a question answered and
            // hold no answer.
            reason: `the developer answered the question ${question.id} « ${question.text} »${question.answer ? `: « ${describeAnswer(question)} »` : ""}`,
            action: `act on the answer, then: pr-tree question apply ${story} ${question.id} --how <${HOWS_APPLIED.join("|")}>`,
          })
      if (
        leaf.pr &&
        leaf.status !== "merged" &&
        stateOfStep("report") === "done" &&
        !["done", "not-applicable"].includes(stateOfStep("orchestrator-check"))
      )
        items.push({
          type: "check-report",
          leaf: leaf.id,
          reason: `the agent of the leaf ${leaf.id} reported, and its work is not checked at the last commit of its pull request #${leaf.pr.number}`,
          action: `pr-tree check ${leaf.id} --story ${story}`,
        })
      // While an agent is at work on the leaf, its next push runs the checks again.
      if (
        leaf.pr?.state === "open" &&
        stateOfStep("ci") === "cancelled" &&
        !leaf.launch.live
      )
        items.push({
          type: "rerun-ci",
          leaf: leaf.id,
          reason: `a check of the pull request #${leaf.pr.number} of the leaf ${leaf.id} was cancelled`,
          action: buildRerunAction(leaf.launch.branch, leaf.pr.headCommit),
        })
    }
    const integration = group.integration
    if (integration?.pr?.state !== "open") continue
    if (integration.pr.conflictsWithBase)
      items.push({
        type: "integration-conflicts",
        leaf: null,
        reason: `the pull request #${integration.pr.number} cannot be merged: ${group.branch} conflicts with ${facts.mainBranch}`,
        action: `tell the developer. Only on their word for this merge: merge ${facts.mainBranch} into ${group.branch} in a worktree of ${group.branch}, never in the main checkout; resolve a conflict only where both sides are kept as they are, ask the developer for any other; push`,
      })
    const stateOfIntegrationCi = findStepOfChecklist(
      integration.steps,
      "ci",
    ).state
    if (stateOfIntegrationCi === "cancelled")
      items.push({
        type: "rerun-ci",
        leaf: null,
        reason: `a check of the pull request #${integration.pr.number} of ${group.branch} was cancelled`,
        action: buildRerunAction(group.branch, integration.pr.headCommit),
      })
    if (stateOfIntegrationCi === "failed")
      items.push({
        type: "integration-ci-failed",
        leaf: null,
        // The commit is named so that a later commit that fails is another item.
        reason: `on the pull request #${integration.pr.number}, which takes ${group.branch} to ${facts.mainBranch}, the commit ${integration.pr.headCommit.slice(0, SHORT_COMMIT_LENGTH)} failed ${integration.pr.checks
          .filter((check) => check.result === "failed")
          .map((check) => check.name)
          .join(", ")}`,
        action: `gh pr checks ${integration.pr.number} names the failed runs, gh run view <run> --log-failed shows why; tell the developer what failed. Fix nothing on ${group.branch} yourself: a defect of the story is a new leaf, once the developer asks for it (pr-tree inbox add ${story} --type plan-correction --words "<their words>")`,
      })
  }
  // The sort keeps the order the items were found in within a type.
  return items.sort(
    (item, other) =>
      ORCHESTRATOR_ITEM_TYPES.indexOf(item.type) -
      ORCHESTRATOR_ITEM_TYPES.indexOf(other.type),
  )
}

/**
 * @param {string | null} branch the head of the pull request whose check was cancelled
 * @param {string} headCommit the last commit of that pull request: a cancelled run of a
 *   commit it replaced is left alone
 * @returns {string} how to start the cancelled run again: GitHub's answer kept by
 *   pr-tree names the checks, not their runs
 */
const buildRerunAction = (branch, headCommit) =>
  `gh run list --branch ${branch} --commit ${headCommit} --status cancelled, then for each run it lists: gh run rerun <run>`

/**
 * One item for every comment of the developer that waits on one pull request: the
 * comments of a review arrive together when the developer submits it, and one agent
 * taking them all costs one launch, one run of the CI and one check, where an agent per
 * comment costs as many of each.
 * @param {string} story the story's key
 * @param {import("./reviewComments.mjs").ReviewCommentToHandle[]} reviewComments those
 *   of one pull request, at least one
 * @returns {OrchestratorItem}
 */
function buildReviewCommentItem(story, reviewComments) {
  const [{ leaf, pr }] = reviewComments
  const count = reviewComments.length
  return {
    type: "review-comment",
    leaf,
    reason: `the developer wrote ${count === 1 ? "a review comment" : `${count} review comments`} on the pull request #${pr} of the leaf ${leaf}`,
    action: [
      `${count === 1 ? "act on it" : `act on the ${count} together`}. A question: answer it in its thread, with a comment that starts with « ${AGENT_COMMENT_MARKER} ».`,
      `The changes asked: give them all to ONE follow-up agent, never one agent per comment (one commit per comment is fine): pr-tree launch ${leaf} --story ${story} --follow-up "<each change asked, with its thread>".`,
      `Then mark handled the comments you did not answer in their thread (those answered are left out by themselves): pr-tree review-comment done ${story} ${reviewComments.map(({ comment }) => comment.id).join(" ")}`,
    ].join(" "),
    reviewComments,
  }
}

/**
 * @param {import("./githubFacts.mjs").ReviewComment} comment
 * @returns {string} who wrote it, when, and its text, whose later lines are indented
 *   under the item they belong to
 */
const describeReviewComment = ({ author, writtenAt, text }) =>
  `${author ?? "a deleted account"}, ${writtenAt}: « ${text.trim().replaceAll("\n", "\n     ")} »`

/**
 * @param {import("./reviewComments.mjs").ReviewCommentToHandle} reviewComment
 * @returns {string[]} where a comment of a `review-comment` item is, its thread and
 *   what was written there, for the orchestrator to know what the developer answers
 */
const describeReviewCommentOfItem = ({
  threadUrl,
  file,
  line,
  comment,
  earlierComments,
}) => [
  `   In ${file}${line === null ? "" : `, line ${line}`}: ${threadUrl}`,
  ...earlierComments.map(
    (earlierComment) => `   Before: ${describeReviewComment(earlierComment)}`,
  ),
  `   Comment ${comment.id}: ${describeReviewComment(comment)}`,
]

/**
 * @param {string} story the story's key
 * @param {OrchestratorItem[]} queue
 * @returns {string} the queue for the orchestrator: each item with why it waits, then
 *   what to run
 */
export const describeOrchestratorQueue = (story, queue) =>
  queue.length === 0
    ? `Nothing waits for the orchestrator on ${story}. Run pr-tree wait ${story} to be told when something does.`
    : [
        `What waits for the orchestrator on ${story}, in the order to do it:`,
        ...queue.flatMap(
          ({ type, reason, action, reviewComments = [] }, position) => [
            `${position + 1}. ${type}: ${reason}`,
            ...reviewComments.flatMap(describeReviewCommentOfItem),
            `   Do: ${action}`,
          ],
        ),
      ].join("\n")

/**
 * @param {OrchestratorItem} item
 * @returns {string} what tells the item from every other one, the same from one
 *   reading of the queue to the next for as long as the item waits
 */
export const nameOrchestratorItem = ({ type, leaf, reason, action }) =>
  // The reason of an agent that left no trace counts the minutes: it changes while
  // nothing new waits.
  [type, leaf, type === "stalled" ? "" : reason, action].join("\n")

/**
 * What ends a `pr-tree wait`: the items the orchestrator was not shown yet. An item it
 * was shown and left there waits for somebody else (a wave for the developer's pick, a
 * worktree the developer's own processes run from) or is kept for later on purpose: it
 * is not told again each time the orchestrator waits.
 * @param {string[]} namesOfItemsShown the names of the items of the last queue printed
 *   that are still in the queue
 * @param {OrchestratorItem[]} queue the queue as it is
 * @returns {OrchestratorItem[]}
 */
export const listItemsNotShownYet = (namesOfItemsShown, queue) =>
  queue.filter(
    (item) => !namesOfItemsShown.includes(nameOrchestratorItem(item)),
  )
