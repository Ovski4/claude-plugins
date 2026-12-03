// @ts-check
// « À toi »: what waits for the developer, above everything else in the Follow view, in
// the order to do it. One card per item: a click picks its node in the tree, or shows
// the Plan view for what is done there; the wave to pick is picked in its card.
import {
  describeEmptyQueue,
  listLeavesTickedOfWave,
  MOVE_OF_WAVE,
  buildTextOfMoveToPaste,
} from "./followCompose.mjs"
import { drawHandOverOfMove, findDraft } from "./followMoves.mjs"
import { createElement, getElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */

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
 * @returns {import("../../lib/computeState.mjs").LeafState[]} the leaves of the state
 */
const listLeavesOfView = (view) =>
  /** @type {import("../../lib/computeState.mjs").State} */ (
    view.state
  ).groups.flatMap((group) => group.leaves)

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
 * The leaves that can be launched now, each with its box, ticked up to the free slots
 * until the developer picks their own, and what sends the pick.
 * @param {FollowView} view
 * @param {{ leaves: string[], freeSlots: number }} wave
 * @returns {HTMLLIElement}
 */
function drawWaveToPick(view, wave) {
  const { translate } = view
  const draft = findDraft(view, MOVE_OF_WAVE)
  const outcome = view.moveOutcomes[MOVE_OF_WAVE]
  const handOver = drawHandOverOfMove(view, MOVE_OF_WAVE, {
    buttonText: translate("move.wave.send"),
    noteWhenKept: translate("move.wave.sent"),
    buildItem() {
      const leaves = listLeavesTickedOfWave(wave, draft)
      return leaves.length ? { type: "wave-picked", leaves } : null
    },
    buildTextToPaste: (item) => buildTextOfMoveToPaste(view.story, item),
  })
  const leavesOfView = listLeavesOfView(view)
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
        // The inbox holds the pick: it shows as sent until the server's next state.
        ...(outcome?.isKept
          ? [
              createElement("p", {
                className: "hand-over-note",
                role: "status",
                text: outcome.note,
              }),
            ]
          : [
              ...wave.leaves.map((leafId) => {
                const box = createElement("input", {
                  type: "checkbox",
                  "data-wave-leaf": leafId,
                })
                box.checked = listLeavesTickedOfWave(wave, draft).includes(
                  leafId,
                )
                box.addEventListener("change", () => {
                  const tickedBefore = listLeavesTickedOfWave(wave, draft)
                  draft.leaves = box.checked
                    ? [...tickedBefore, leafId]
                    : tickedBefore.filter((ticked) => ticked !== leafId)
                  handOver.enableWhenPrepared()
                })
                const leaf = leavesOfView.find((each) => each.id === leafId)
                return createElement("label", { className: "review-check" }, [
                  box,
                  createElement("span", {
                    text: `${leafId} · ${leaf?.title ?? ""}`,
                  }),
                ])
              }),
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
  const { node } = item
  if (item.wave) return drawWaveToPick(view, item.wave)
  if (node === null) return drawItemOfPlan(view, item)
  const leaf =
    node.kind === "leaf"
      ? listLeavesOfView(view).find((leafOfState) => leafOfState.id === node.id)
      : undefined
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
            : [translate("queue.lines", { lines: item.lines })]),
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
 * Draws the queue's heading with its count, then its cards, or what it says when
 * nothing waits. Nothing while the state is not known.
 * @param {FollowView} view
 */
export function drawQueue(view) {
  const { translate, state } = view
  const items = state?.developerQueue ?? []
  getElement("queue-title").textContent = translate("queue.title", {
    count: items.length,
  })
  getElement("queue").replaceChildren(
    ...items.map((item) => drawQueueItem(view, item)),
  )
  const emptyText = getElement("queue-empty")
  emptyText.hidden = !state || items.length > 0
  emptyText.textContent = state ? describeEmptyQueue(state, translate) : ""
}
