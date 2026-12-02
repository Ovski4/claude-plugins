// @ts-check
// « À toi »: what waits for the developer, above everything else in the Follow view, in
// the order to do it. One card per item; a click picks its node in the tree.
import { describeEmptyQueue } from "./followCompose.mjs"
import { createElement, getElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */

/**
 * @param {FollowView} view
 * @param {import("../../lib/developerQueue.mjs").QueueItem} item
 * @returns {HTMLLIElement}
 */
function drawQueueItem(view, item) {
  const { translate } = view
  const { node } = item
  const leaf =
    node.kind === "leaf"
      ? /** @type {import("../../lib/computeState.mjs").State} */ (
          view.state
        ).groups
          .flatMap((group) => group.leaves)
          .find((leafOfState) => leafOfState.id === node.id)
      : undefined
  const card = createElement(
    "button",
    { type: "button", className: "queue-item", "data-queue": item.type },
    [
      createElement("span", {
        className: `item-badge ${item.type}`,
        text: translate(`queue.tag.${item.type}`),
      }),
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
