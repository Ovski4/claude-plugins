// @ts-check
// « À toi »: what waits for the developer, above everything else in the Follow view, in
// the order to do it. One card per item: a click picks its node in the tree, or shows
// the Plan view for what is done there; the wave to pick is picked in its card.
import {
  buildTextOfWaveToPaste,
  describeEmptyQueue,
  findNodeInState,
  listLeavesTickedOfWave,
} from "./followCompose.mjs"
import { drawHandOver, drawHandOverNote } from "./followMoves.mjs"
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
const findLeafOfView = (view, leafId) => {
  const found = findNodeInState(/** @type {State} */ (view.state), {
    kind: "leaf",
    id: leafId,
  })
  return found && "leaf" in found ? found.leaf : undefined
}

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
    buttonText: translate("move.wave.send"),
    noteWhenKept: translate("move.wave.sent"),
    buildItem: () =>
      listTicked().length
        ? { type: "wave-picked", leaves: listTicked() }
        : null,
    buildTextToPaste: (item) =>
      buildTextOfWaveToPaste(view.story, /** @type {string[]} */ (item.leaves)),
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
      handOver.enableWhenPrepared()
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
 * @param {import("../../lib/developerQueue.mjs").QueueItem} item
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
  // Every other item is about a leaf or a feature branch.
  const node = /** @type {NonNullable<typeof item.node>} */ (item.node)
  const leaf = node.kind === "leaf" ? findLeafOfView(view, node.id) : undefined
  const card = createElement(
    "button",
    { type: "button", className: "queue-item", "data-queue": item.type },
    [
      drawTagOfItem(view, item.type),
      leaf
        ? createElement("strong", { text: `${leaf.id} · ${leaf.title}` })
        : createElement("code", {
            text: /** @type {{ branch: string }} */ (node).branch,
          }),
      createElement("span", {
        className: "leaf-detail",
        text: [
          item.question
            ? item.question.text
            : translate("queue.context", { number: String(item.prNumber) }),
          ...(item.lines === null || item.question
            ? []
            : [translate("queue.lines", { count: item.lines })]),
          ...(item.isQuick ? [translate("queue.quick")] : []),
        ].join(" · "),
      }),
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
 * Draws the queue's heading with its count, then its cards and the wave picked that
 * waits for the orchestrator, or what it says when nothing waits. Nothing while the
 * state is not known.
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
    ...items.map((item) => drawQueueItem(view, item)),
    ...(leavesOfWavePicked.length
      ? [drawWaveWaitingNote(view, leavesOfWavePicked)]
      : []),
  )
  const emptyText = getElement("queue-empty")
  // The wave's note stands in for it: the developer's pick is still on its way.
  emptyText.hidden = !state || items.length > 0 || leavesOfWavePicked.length > 0
  emptyText.textContent = state ? describeEmptyQueue(state, translate) : ""
}
