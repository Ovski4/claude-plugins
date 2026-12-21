// @ts-check
// « À toi »: what waits for the developer, above everything else in the Follow view, in
// the order to do it. One card per item: a click picks its node in the tree, or shows
// the Plan view for what is done there; the wave to pick is picked in its card; the
// questions of one leaf share a card, whose button opens them to answer them. Under
// them, greyed, the open pull requests that are not the developer's move, each with what
// it waits for: every open pull request of the plan is told in this section.
import {
  buildTextOfWaveToPaste,
  describeEmptyQueue,
  describeLeafStatus,
  findIntegrationStatus,
  findLeafInState,
  findNodeInState,
  listLeavesTickedOfWave,
  listQuestionsToAnswer,
} from "./followCompose.mjs"
import {
  drawAnswerAction,
  drawHandOver,
  drawHandOverNote,
  drawNamesOfQuestions,
} from "./followMoves.mjs"
import { createElement, getElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("../../lib/computeState.mjs").State} State */

// The key the wave picked is handed over under, among the developer's moves.
const HAND_OVER_OF_WAVE = "wave"

/**
 * @param {FollowView} view
 * @param {string} type the item's
 * @returns {HTMLSpanElement} the tag that names what the developer does
 */
const drawTagOfItem = ({ translate }, type) =>
  createElement("span", {
    className: `item-badge ${type}`,
    text: translate(`queue.tag.${type}`),
  })

/**
 * @param {FollowView} view
 * @param {string} leafId
 * @returns {import("../../lib/computeState.mjs").LeafState | undefined}
 */
const findLeafOfView = (view, leafId) =>
  findLeafInState(/** @type {State} */ (view.state), leafId)

/**
 * What the developer does in the Plan view: a question of the plan to decide, or the
 * plan to approve. A click shows that view.
 * @param {FollowView} view
 * @param {import("../../lib/developerQueue.mjs").QueueItem} item
 * @returns {HTMLLIElement}
 */
function drawItemOfPlan(view, item) {
  const card = createElement(
    "button",
    { type: "button", className: "queue-item", "data-queue": item.type },
    [
      drawTagOfItem(view, item.type),
      createElement("strong", {
        text: item.planQuestion?.text ?? view.translate("queue.approve"),
      }),
    ],
  )
  card.addEventListener("click", () => getElement("tab-plan").click())
  return createElement("li", {}, [card])
}

/**
 * The leaves that can be launched now, each with its box, and what sends the pick. The
 * wave's proposal is ticked until the developer ticks their own; no more boxes than the
 * free slots can be ticked.
 * @param {FollowView} view
 * @param {import("../../lib/orchestratorQueue.mjs").WaveToOffer} wave
 * @returns {HTMLLIElement}
 */
function drawWaveToPick(view, wave) {
  const { translate } = view
  const outcome = view.handOverOutcomes[HAND_OVER_OF_WAVE]
  const listTicked = () => listLeavesTickedOfWave(wave, view.wavePick)
  const handOver = drawHandOver(view, HAND_OVER_OF_WAVE, {
    describeButton: () => translate("move.wave.send"),
    describeKept: () => translate("move.wave.sent"),
    listItems: () =>
      listTicked().length
        ? [{ type: "wave-picked", leaves: listTicked() }]
        : [],
    buildTextToPaste: ([wavePicked]) =>
      buildTextOfWaveToPaste(
        view.story,
        /** @type {string[]} */ (wavePicked.leaves),
      ),
    whenKept: () => (view.wavePick = null),
  })
  const ticked = listTicked()
  const boxes = wave.leaves.map((leafId) => {
    const box = createElement("input", {
      type: "checkbox",
      "data-wave-leaf": leafId,
      "data-focus-key": `wave:${leafId}`,
    })
    box.checked = ticked.includes(leafId)
    return box
  })
  const limitTicksToFreeSlots = () => {
    const tickedCount = listTicked().length
    for (const box of boxes)
      box.disabled = !box.checked && tickedCount >= wave.freeSlots
  }
  limitTicksToFreeSlots()
  for (const box of boxes)
    box.addEventListener("change", () => {
      view.wavePick = {
        offered: wave.leaves,
        picked: boxes
          .filter((each) => each.checked)
          .map((each) => /** @type {string} */ (each.dataset.waveLeaf)),
      }
      limitTicksToFreeSlots()
      handOver.showWhatIsPrepared()
    })
  return createElement("li", {}, [
    createElement(
      "div",
      { className: "queue-item wave-to-pick", "data-queue": "pick-wave" },
      [
        drawTagOfItem(view, "pick-wave"),
        createElement("span", {
          className: "leaf-detail",
          text: translate("queue.wave.slots", { count: wave.freeSlots }),
        }),
        // Kept by the inbox: the pick shows as sent until a state holds it.
        ...(outcome?.keptAt
          ? [drawHandOverNote(outcome)]
          : [
              ...boxes.map((box, position) =>
                createElement("label", { className: "review-check" }, [
                  box,
                  createElement("span", {
                    text: `${wave.leaves[position]} · ${findLeafOfView(view, wave.leaves[position])?.title ?? ""}`,
                  }),
                ]),
              ),
              ...handOver.elements,
            ]),
      ],
    ),
  ])
}

/**
 * @param {FollowView} view
 * @param {import("../../lib/pullRequestsWaitingOnOthers.mjs").PullRequestWait} wait
 * @returns {string} "ton commentaire de revue attend une réponse depuis le 27/11/2026
 *   09:10:00", "attend le merge de 4.1"
 */
function describeWaitOfPullRequest(
  { translate, words },
  { reason, since, leaves },
) {
  const waitsFor = translate(`queue.waitsFor.${reason}`, {
    leaves: leaves?.join(", ") ?? "",
  })
  return since === null
    ? waitsFor
    : translate("queue.waitsSince", { waitsFor, time: words.formatTime(since) })
}

/**
 * @param {FollowView} view
 * @param {NonNullable<import("../../lib/developerQueue.mjs").QueueItem["node"]>} node
 * @returns {HTMLElement} the leaf's id and title, or the feature branch's name
 */
function drawNameOfNode(view, node) {
  const leaf = node.kind === "leaf" ? findLeafOfView(view, node.id) : undefined
  return leaf
    ? createElement("strong", { text: `${leaf.id} · ${leaf.title}` })
    : createElement("code", {
        text: /** @type {{ branch: string }} */ (node).branch,
      })
}

/**
 * @param {FollowView} view
 * @param {import("../../lib/pullRequestsWaitingOnOthers.mjs").PullRequestWaitingOnOthers["node"]} node
 * @returns {string} the words of the tree's last column for the leaf or the feature
 *   branch: "Échec : PR brouillon et auto-relecture", "En attente"
 */
function describeStatusOfNode({ state, translate, labelOfStep }, node) {
  const nodeInState =
    /** @type {NonNullable<ReturnType<typeof findNodeInState>>} */ (
      findNodeInState(/** @type {State} */ (state), node)
    )
  return "leaf" in nodeInState
    ? describeLeafStatus(nodeInState.leaf, labelOfStep, translate)
    : translate(
        `integrationStatus.${findIntegrationStatus(
          /** @type {NonNullable<typeof nodeInState.group.integration>} */ (
            nodeInState.group.integration
          ).steps,
        )}`,
      )
}

/**
 * An open pull request that is not the developer's move, its tag naming why. A click
 * picks its node in the tree, as a card of the queue does.
 * @param {FollowView} view
 * @param {import("../../lib/pullRequestsWaitingOnOthers.mjs").PullRequestWaitingOnOthers} pullRequest
 * @returns {HTMLLIElement}
 */
function drawPullRequestWaitingOnOthers(view, pullRequest) {
  const { translate } = view
  const { node } = pullRequest
  // For `other`, nothing more precise is known: the leaf's or the branch's status is the
  // tag, and the line under it has only the pull request's number.
  const [tag, ...waitOfPullRequest] =
    pullRequest.reason === "other"
      ? [describeStatusOfNode(view, node)]
      : [
          translate(`queue.waitsFor.tag.${pullRequest.reason}`),
          describeWaitOfPullRequest(view, pullRequest),
        ]
  const card = createElement(
    "button",
    {
      type: "button",
      className: "pull-request-waiting",
      "data-waits-for": pullRequest.reason,
    },
    [
      createElement("span", { className: "item-badge", text: tag }),
      drawNameOfNode(view, node),
      createElement("span", {
        className: "leaf-detail",
        text: [
          translate("queue.context", { number: String(pullRequest.prNumber) }),
          ...waitOfPullRequest,
        ].join(" · "),
      }),
    ],
  )
  card.addEventListener("click", () => view.showNode(node))
  return createElement("li", {}, [card])
}

/**
 * The questions of one leaf, in one card: the leaf, how many questions it asks, each by
 * its name, and what opens them to answer them.
 * @param {FollowView} view
 * @param {import("../../lib/developerQueue.mjs").QueueItem} firstAnswerItem the item of
 *   the leaf's first question in the queue
 * @returns {HTMLLIElement[]} the card; none once the inbox keeps an answer to each
 *   question
 */
function drawQuestionsOfLeafInQueue(view, firstAnswerItem) {
  const { translate } = view
  const node = /** @type {{ kind: "leaf", id: string }} */ (
    firstAnswerItem.node
  )
  const questionsToAnswer = listQuestionsToAnswer(
    /** @type {import("../../lib/computeState.mjs").LeafState} */ (
      findLeafOfView(view, node.id)
    ),
    view.handOverOutcomes,
  )
  if (questionsToAnswer.length === 0) return []
  return [
    createElement("li", { className: "queue-questions" }, [
      createElement(
        "div",
        { className: "questions-card", "data-queue": "answer" },
        [
          createElement("div", { className: "questions-card-heading" }, [
            createElement("div", {}, [
              drawNameOfNode(view, node),
              createElement("span", { className: "leaf-detail" }, [
                createElement("span", {
                  className: "questions-count",
                  text: translate("queue.questions", {
                    count: questionsToAnswer.length,
                  }),
                }),
                firstAnswerItem.unblocks.length
                  ? createElement("span", {
                      className: "blocks",
                      text: ` · ${translate("queue.blocks", { count: firstAnswerItem.unblocks.length })}`,
                    })
                  : null,
              ]),
            ]),
            drawAnswerAction(view, node.id, questionsToAnswer.length, "queue"),
          ]),
          drawNamesOfQuestions(questionsToAnswer),
        ],
      ),
    ]),
  ]
}

/**
 * @param {FollowView} view
 * @param {import("../../lib/developerQueue.mjs").QueueItem} item one that is not a
 *   question of a leaf
 * @returns {HTMLLIElement}
 */
function drawQueueItem(view, item) {
  const { translate } = view
  switch (item.type) {
    case "pick-wave":
      return drawWaveToPick(
        view,
        /** @type {NonNullable<typeof item.wave>} */ (item.wave),
      )
    case "decide":
    case "approve":
      return drawItemOfPlan(view, item)
  }
  // Every other item is about the pull request of a leaf or of a feature branch.
  const node = /** @type {NonNullable<typeof item.node>} */ (item.node)
  const card = createElement(
    "button",
    { type: "button", className: "queue-item", "data-queue": item.type },
    [
      drawTagOfItem(view, item.type),
      drawNameOfNode(view, node),
      createElement("span", {
        className: "leaf-detail",
        text: [
          translate("queue.context", { number: String(item.prNumber) }),
          ...(item.lines === null
            ? []
            : [translate("queue.lines", { count: item.lines })]),
          ...(item.isQuick ? [translate("queue.quick")] : []),
        ].join(" · "),
      }),
      item.type === "ci-failed"
        ? createElement("span", {
            className: "leaf-detail ci-failed",
            text: translate("queue.ciFailed"),
          })
        : null,
      item.stepsNotDone?.length
        ? createElement("span", {
            className: "leaf-detail steps-not-done",
            text: translate("queue.stepsNotDone", {
              steps: item.stepsNotDone
                .map((stepId) => view.labelOfStep[stepId])
                .join(", "),
            }),
          })
        : null,
      item.unblocks.length
        ? createElement("span", {
            className: "leaf-detail blocks",
            text: translate("queue.blocks", { count: item.unblocks.length }),
          })
        : null,
    ],
  )
  card.addEventListener("click", () => view.showNode(node))
  return createElement("li", {}, [card])
}

/**
 * @param {FollowView} view
 * @param {string[]} leavesOfWavePicked
 * @returns {HTMLLIElement} that the leaves picked wait for the orchestrator to launch
 *   them: the wave's card is gone until it does
 */
const drawWaveWaitingNote = ({ translate }, leavesOfWavePicked) =>
  createElement("li", {}, [
    createElement("p", {
      className: "hand-over-note",
      "data-wave-waiting": leavesOfWavePicked.join(","),
      text: translate("move.wave.waiting", {
        leaves: leavesOfWavePicked.join(", "),
      }),
    }),
  ])

/**
 * @param {FollowView} view
 * @param {import("../../lib/developerQueue.mjs").QueueItem[]} items
 * @returns {HTMLLIElement[]} one card per item, but for the questions of a leaf, which
 *   share one card at the place of the leaf's first question
 */
function drawQueueItems(view, items) {
  /** @type {string[]} */
  const leavesWithQuestionsDrawn = []
  return items.flatMap((item) => {
    if (item.type !== "answer") return [drawQueueItem(view, item)]
    const leafId = /** @type {{ id: string }} */ (item.node).id
    if (leavesWithQuestionsDrawn.includes(leafId)) return []
    leavesWithQuestionsDrawn.push(leafId)
    return drawQuestionsOfLeafInQueue(view, item)
  })
}

/**
 * Draws the queue's heading with its count, then its cards and the wave picked that
 * waits for the orchestrator, or what it says when nothing waits, then the open pull
 * requests that are not the developer's move: the count leaves them out. Nothing while
 * the state is not known.
 * @param {FollowView} view
 */
export function drawQueue(view) {
  const { translate, state } = view
  const items = state?.developerQueue ?? []
  const leavesOfWavePicked = state?.waitingInInbox.leavesOfWavePicked ?? []
  getElement("queue-title").textContent = translate("queue.title", {
    count: items.length,
  })
  getElement("queue").replaceChildren(
    ...drawQueueItems(view, items),
    ...(leavesOfWavePicked.length
      ? [drawWaveWaitingNote(view, leavesOfWavePicked)]
      : []),
  )
  getElement("queue-waiting-on-others").replaceChildren(
    ...(state?.pullRequestsWaitingOnOthers ?? []).map((pullRequest) =>
      drawPullRequestWaitingOnOthers(view, pullRequest),
    ),
  )
  const emptyText = getElement("queue-empty")
  // The wave's note stands in for it: the developer's pick is still on its way.
  emptyText.hidden = !state || items.length > 0 || leavesOfWavePicked.length > 0
  emptyText.textContent = state ? describeEmptyQueue(state, translate) : ""
}
