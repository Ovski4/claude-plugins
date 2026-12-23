// @ts-check
// The leaves' statuses that are a move of the developer on the leaf's pull request. In a
// file of its own, with nothing of Node: the page takes it too. Pure.

/**
 * Each such status, and the developer's move it is: the type of the item it raises in
 * the developer's queue, and the move the leaf's panel shows.
 * @type {Partial<Record<import("./leafStatus.mjs").LeafStatus, "ci-failed" | "merge" | "review">>}
 */
export const DEVELOPER_MOVE_OF_LEAF_STATUS = {
  "ci-failed": "ci-failed",
  mergeable: "merge",
  "to-review": "review",
}
