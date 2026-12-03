// @ts-check
// What the Follow view works out from the state before it draws anything: how a leaf's
// status and a drift item are said, where a feature branch stands, which node is
// picked. Pure: no document here.

/** @typedef {import("../pageTexts.mjs").Translate} Translate */
/** @typedef {import("../../lib/computeState.mjs").State} State */
/** @typedef {import("../../lib/computeState.mjs").LeafState} LeafState */
/** @typedef {import("../../lib/computeState.mjs").Group} Group */
/** @typedef {import("../../lib/computeState.mjs").StepState} StepState */
/**
 * @typedef {{ kind: "leaf", id: string } | { kind: "integration", branch: string }} FollowNode
 * What the developer can pick in the tree: a leaf, or the pull request that takes a
 * feature branch to the main branch.
 */

/**
 * @param {FollowNode | null} node
 * @param {FollowNode | null} otherNode
 */
export const isSameNode = (node, otherNode) =>
  JSON.stringify(node) === JSON.stringify(otherNode)

/**
 * @param {State} state
 * @param {FollowNode | null} node
 * @returns {{ leaf: LeafState, group: Group } | { group: Group } | null} what the state
 *   holds of the node; null for no node, or one the state no longer has
 */
export function findNodeInState(state, node) {
  for (const group of state.groups) {
    if (node?.kind === "integration" && group.branch === node.branch)
      return group.integration ? { group } : null
    const leaf =
      node?.kind === "leaf"
        ? group.leaves.find((leafOfGroup) => leafOfGroup.id === node.id)
        : undefined
    if (leaf) return { leaf, group }
  }
  return null
}

/**
 * @param {StepState[]} steps the checklist of a feature branch
 * @returns {"merged" | "mergeable" | "failed" | "waiting"}
 */
export function findIntegrationStatus(steps) {
  const mergedStep = /** @type {StepState} */ (steps.at(-1))
  if (mergedStep.state === "done") return "merged"
  if (mergedStep.state === "yours") return "mergeable"
  return steps.some((step) => step.state === "failed") ? "failed" : "waiting"
}

/**
 * @param {LeafState} leaf
 * @param {Record<string, string>} labelOfStep per step id, in the page's language
 * @param {Translate} translate
 * @returns {string} "À relire", "Échec : CI de la PR", "Besoin de 4.1"
 */
export function describeLeafStatus(leaf, labelOfStep, translate) {
  if (leaf.status === "blocked")
    return translate("status.blocked", {
      leaves: leaf.needs
        .filter((need) => !need.met)
        .map((need) => need.leaf)
        .join(", "),
    })
  // Once every question is answered, what waits is the orchestrator's act.
  if (leaf.status === "question")
    return translate(
      leaf.questionsWaitFor === "developer"
        ? "status.question"
        : "status.question.answered",
    )
  if (leaf.status !== "failed" && leaf.status !== "running")
    return translate(`status.${leaf.status}`)
  // An agent at work may be between two steps: none is running then.
  const stepInThatState = leaf.steps.find((step) => step.state === leaf.status)
  return stepInThatState
    ? translate(`status.${leaf.status}`, {
        step: labelOfStep[stepInThatState.id],
      })
    : translate("status.running.noStep")
}

/**
 * @param {import("../../lib/drift.mjs").DriftItem} driftItem
 * @param {Record<string, string>} labelOfStep per step id, in the page's language
 * @param {Translate} translate
 * @returns {string} one line that says where the leaf departs from the plan
 */
export function describeDrift({ kind, facts }, labelOfStep, translate) {
  /** @type {any} */
  const seen = facts
  /** @param {string[]} texts */
  const quoteEach = (texts) => texts.map((text) => `"${text}"`).join(", ")
  switch (kind) {
    case "file-outside-plan":
      return translate(`drift.${kind}`, { paths: seen.paths.join(", ") })
    case "file-of-another-leaf":
      return translate(`drift.${kind}`, {
        paths: seen.paths
          .map((/** @type {string} */ path, /** @type {number} */ pathIndex) =>
            translate("drift.fileOfLeaf", {
              path,
              leaf: seen.ownerLeafIds[pathIndex],
            }),
          )
          .join(", "),
      })
    case "over-target":
      return translate(
        seen.reason === undefined
          ? "drift.over-target.noReason"
          : `drift.${kind}`,
        seen,
      )
    case "wrong-base":
      return translate(`drift.${kind}`, {
        base: seen.base,
        bases: seen.expectedBases.join(translate("seen.or")),
      })
    case "step-out-of-order":
      return translate(`drift.${kind}`, {
        laterStep: labelOfStep[seen.laterDoneStep],
        skippedSteps: seen.skippedSteps
          .map((/** @type {string} */ stepId) => labelOfStep[stepId])
          .join(", "),
      })
    case "commit-format":
      return [
        ...(seen.subjectsOffPattern.length
          ? [
              translate("drift.commit-format.pattern", {
                pattern: seen.commitPattern,
                subjects: quoteEach(seen.subjectsOffPattern),
              }),
            ]
          : []),
        ...(seen.subjectsWithForbiddenTrailer.length
          ? [
              translate("drift.commit-format.trailers", {
                trailers: seen.forbiddenTrailers.join(", "),
                subjects: quoteEach(seen.subjectsWithForbiddenTrailer),
              }),
            ]
          : []),
      ].join(" · ")
    case "plan-changed":
      return seen.isNewLeaf
        ? translate("drift.plan-changed.newLeaf")
        : translate(`drift.${kind}`, { fields: seen.changedFields.join(", ") })
    case "stack-too-deep":
      return translate(`drift.${kind}`, {
        base: seen.base,
        leaf: seen.stackedLeafId,
      })
    default:
      // The kinds whose facts are the words their text takes, or that have none.
      return translate(`drift.${kind}`, seen)
  }
}

/**
 * @param {State} state
 * @param {Translate} translate
 * @returns {string} what the queue says when nothing waits for the developer
 */
export function describeEmptyQueue({ counts }, translate) {
  if (counts.leaves > 0 && counts.merged === counts.leaves)
    return translate("queue.empty.allMerged")
  return counts.running
    ? translate("queue.empty.agents", { count: counts.running })
    : translate("queue.empty")
}

/**
 * @param {State} state
 * @param {Translate} translate
 * @returns {string} the agents at work over those the plan lets work together, the
 *   merged pull requests, and the drift when there is any
 */
export const describeSummary = ({ counts, drift, slots }, translate) =>
  [
    translate("summary.slots", { count: slots.taken, total: slots.total }),
    translate("summary.merged", counts),
    ...(drift.length
      ? [translate("summary.drift", { count: drift.length })]
      : []),
  ].join(" · ")

/**
 * @typedef {object} MoveDraft what the developer prepared and has not handed over: an
 *   answer to a question of a leaf, or changes to ask for on a leaf
 * @property {number | null} option the option they picked, from 0; null when none is
 * @property {string} words their own words, as typed
 * @property {string[] | null} leaves the leaves they ticked to launch; null while they
 *   left what the page proposes as it is
 */

/** What the developer picks leaves to launch under, among their moves. */
export const MOVE_OF_WAVE = "wave"

/**
 * @param {{ leaves: string[], freeSlots: number }} wave the leaves that can be
 *   launched now, in the plan's order, and how many of them at most
 * @param {MoveDraft} draft
 * @returns {string[]} the leaves ticked: the developer's pick among those that can
 *   still be launched, or the first ones up to the free slots while they picked none
 */
export const listLeavesTickedOfWave = (wave, { leaves }) =>
  leaves === null
    ? wave.leaves.slice(0, wave.freeSlots)
    : wave.leaves.filter((leafId) => leaves.includes(leafId))

/**
 * @param {string} questionId
 * @returns {string} what the answer to a leaf's question is filed under: "answer:4.2/1"
 */
export const nameMoveOfAnswer = (questionId) => `answer:${questionId}`

/**
 * @param {string} leafId
 * @returns {string} what the changes asked on a leaf are filed under: "changes:4.2"
 */
export const nameMoveOfChanges = (leafId) => `changes:${leafId}`

/**
 * @param {string} questionId
 * @param {MoveDraft} draft
 * @returns {import("../../lib/inbox.mjs").GivenItem | null} the answer as the inbox takes
 *   it; null while the developer picked no option and wrote nothing
 */
export function buildAnswerItem(questionId, { option, words }) {
  const ownWords = words.trim()
  if (option === null && ownWords === "") return null
  return {
    type: "answer",
    question: questionId,
    ...(option !== null && { option }),
    ...(ownWords !== "" && { words: ownWords }),
  }
}

/**
 * @param {string} leafId
 * @param {MoveDraft} draft
 * @returns {import("../../lib/inbox.mjs").GivenItem | null} the request for changes as
 *   the inbox takes it; null while the developer wrote nothing
 */
export function buildChangesItem(leafId, { words }) {
  const ownWords = words.trim()
  return ownWords === ""
    ? null
    : { type: "changes-requested", leaf: leafId, words: ownWords }
}

/**
 * The text the developer pastes in the conversation for the orchestrator when no
 * server takes their move, in English whatever the page's language. Their own words
 * are carried unchanged.
 * @param {string} story the story's key
 * @param {import("../../lib/inbox.mjs").GivenItem} item an answer to a leaf's question,
 *   a request for changes, or the leaves to launch
 * @param {string[]} [options] those of the question answered
 * @returns {string}
 */
export function buildTextOfMoveToPaste(story, item, options = []) {
  if (item.leaves)
    return `Leaves to launch now on ${story}: ${item.leaves.join(", ")}\nKeep it with pr-tree inbox add ${story} --type wave-picked --leaves ${item.leaves.join(",")}`
  const whatIsGiven =
    item.type === "answer"
      ? `Answer to the question ${item.question} of ${story}: ${[
          ...(item.option === undefined
            ? []
            : [`option ${item.option}, "${options[item.option]}"`]),
          ...(item.words === undefined ? [] : [`« ${item.words} »`]),
        ].join(" — ")}`
      : `Changes requested on the leaf ${item.leaf} of ${story}: « ${item.words} »`
  return `${whatIsGiven}\nKeep it with pr-tree inbox add ${story} --type ${item.type}, my words unchanged.`
}

/**
 * @param {LeafState} leaf
 * @returns {boolean} whether the developer can ask for changes on the leaf: its pull
 *   request is open and no agent works on it
 */
export const canChangesBeAsked = (leaf) =>
  leaf.pr?.state === "open" && !leaf.launch.live

/**
 * @param {State} state
 * @param {string} leafId
 * @returns {boolean} whether changes the developer asked on the leaf wait for the
 *   orchestrator to launch an agent
 */
export const areChangesWaitingForOrchestrator = (state, leafId) =>
  state.orchestratorQueue.some(
    (item) => item.type === "launch-follow-up" && item.leaf === leafId,
  )
