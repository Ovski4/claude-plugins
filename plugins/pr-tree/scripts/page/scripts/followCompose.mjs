// @ts-check
// What the Follow view works out from the state before it draws anything: how a leaf's
// status and a drift item are said, where a feature branch stands, which node is
// picked. Pure: no document here.

/** @typedef {import("../pageTexts.mjs").Translate} Translate */
/** @typedef {import("../../lib/computeState.mjs").State} State */
/** @typedef {import("../../lib/computeState.mjs").LeafState} LeafState */
/** @typedef {import("../../lib/computeState.mjs").Group} Group */
/** @typedef {import("../../lib/computeState.mjs").StepState} StepState */
/** @typedef {import("../../lib/questions.mjs").Question} Question */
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
 * @param {State} state
 * @param {string} leafId
 * @returns {LeafState | undefined} the leaf as the state holds it
 */
export function findLeafInState(state, leafId) {
  const found = findNodeInState(state, { kind: "leaf", id: leafId })
  return found && "leaf" in found ? found.leaf : undefined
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
    case "over-limit":
      return translate(
        seen.acceptedWords === undefined
          ? `drift.${kind}`
          : seen.acceptedLineKind === "raw"
            ? "drift.over-limit.accepted.raw"
            : "drift.over-limit.accepted",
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
 * @returns {string} what the queue says when nothing waits for the developer; "all
 *   merged" once no pull request is left open, a feature branch's included
 */
export function describeEmptyQueue(
  { counts, pullRequestsWaitingOnOthers },
  translate,
) {
  if (
    counts.leaves > 0 &&
    counts.merged + counts.cancelled === counts.leaves &&
    pullRequestsWaitingOnOthers.length === 0
  )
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
 * @typedef {object} AnswerDraft the answer to a question of a leaf, as the developer
 *   prepares it
 * @property {number | null} option the option they picked, from 0; null when none is
 * @property {string} words their own words, as typed
 */
/**
 * @typedef {object} WavePick the leaves the developer ticked in a wave offered to them
 * @property {string[]} offered the leaves of the wave they ticked in: a wave offered
 *   later, with other leaves, starts from its own proposal
 * @property {string[]} picked
 */

/**
 * @param {string} questionId
 * @param {AnswerDraft} draft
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
 * @param {Pick<Question, "title" | "text">} question
 * @returns {string} what the question is listed under where several are shown together:
 *   its title, else its whole text
 */
export const nameQuestionInList = ({ title, text }) => title ?? text

/**
 * @param {LeafState} leaf
 * @param {Record<string, { keptAt: string | null }>} handOverOutcomes per move, by the
 *   key it is handed over under, what became of its last hand-over
 * @returns {Question[]} the questions of the leaf the developer has still to answer:
 *   those that are open, less those whose answer the inbox keeps
 */
export const listQuestionsToAnswer = (leaf, handOverOutcomes) =>
  leaf.questions.filter(
    (question) =>
      question.status === "open" &&
      !handOverOutcomes[`answer:${question.id}`]?.keptAt,
  )

/**
 * @param {Question[]} questions
 * @param {Record<string, AnswerDraft>} answerDrafts per question id
 * @returns {import("../../lib/inbox.mjs").GivenItem[]} the answers prepared, as the
 *   inbox takes them, in the questions' order
 */
export const listAnswerItemsPrepared = (questions, answerDrafts) =>
  questions.flatMap((question) => {
    const draft = answerDrafts[question.id]
    const answerItem = draft ? buildAnswerItem(question.id, draft) : null
    return answerItem ? [answerItem] : []
  })

/**
 * @param {string} leafId
 * @param {string} words as typed
 * @returns {import("../../lib/inbox.mjs").GivenItem | null} the request for changes as
 *   the inbox takes it; null while the developer wrote nothing
 */
export function buildChangesItem(leafId, words) {
  const ownWords = words.trim()
  return ownWords === ""
    ? null
    : { type: "changes-requested", leaf: leafId, words: ownWords }
}

/**
 * @param {import("../../lib/orchestratorQueue.mjs").WaveToOffer} wave
 * @param {WavePick | null} pick
 * @returns {string[]} the leaves ticked: the developer's pick in this wave, else the
 *   one the wave proposes
 */
export const listLeavesTickedOfWave = (wave, pick) =>
  pick && pick.offered.join() === wave.leaves.join()
    ? pick.picked
    : wave.proposed

// The texts below are what the developer pastes in the conversation when no server
// takes their move: in English whatever the page's language, for the orchestrator, with
// their own words unchanged.

/**
 * @param {string} story the story's key
 * @param {{ question?: string, option?: number, words?: string }} answerItem
 * @param {string[]} options those of the question answered
 * @returns {string}
 */
export const buildTextOfAnswerToPaste = (
  story,
  { question, option, words },
  options,
) =>
  `Answer to the question ${question} of ${story}: ${[
    ...(option === undefined ? [] : [`option ${option}, "${options[option]}"`]),
    ...(words === undefined ? [] : [`« ${words} »`]),
  ].join(
    " — ",
  )}\nKeep it with pr-tree inbox add ${story} --type answer, my words unchanged.`

/**
 * @param {string} story the story's key
 * @param {{ question?: string, option?: number, words?: string }[]} answerItems
 * @param {Question[]} questions those answered, among others
 * @returns {string} one block per answer, a blank line between two
 */
export const buildTextOfAnswersToPaste = (story, answerItems, questions) =>
  answerItems
    .map((answerItem) =>
      buildTextOfAnswerToPaste(
        story,
        answerItem,
        /** @type {Question} */ (
          questions.find((question) => question.id === answerItem.question)
        ).options,
      ),
    )
    .join("\n\n")

/**
 * @param {string} story the story's key
 * @param {{ leaf?: string, words?: string }} changesItem
 * @returns {string}
 */
export const buildTextOfChangesToPaste = (story, { leaf, words }) =>
  `Changes requested on the leaf ${leaf} of ${story}: « ${words} »\nKeep it with pr-tree inbox add ${story} --type changes-requested, my words unchanged.`

/**
 * @param {string} story the story's key
 * @param {string[]} leaves the leaves picked
 * @returns {string}
 */
export const buildTextOfWaveToPaste = (story, leaves) =>
  `Leaves to launch now on ${story}: ${leaves.join(", ")}\nKeep it with pr-tree inbox add ${story} --type wave-picked --leaves ${leaves.join(",")}`

/**
 * @param {LeafState} leaf
 * @returns {boolean} whether the developer can ask for changes on the leaf: its pull
 *   request is open and no agent works on it
 */
export const canChangesBeAsked = (leaf) =>
  leaf.pr?.state === "open" && !leaf.launch.live
