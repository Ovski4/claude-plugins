// @ts-check
// What every command an agent runs starts with: the main checkout, its settings, and the
// leaf of the current branch.
import { findCurrentLeaf, findMainCheckout } from "../lib/mainCheckout.mjs"
import { readSettings } from "../lib/settings.mjs"

/**
 * @param {string} currentFolder a folder of the leaf's worktree
 */
export function openLeafOfCurrentBranch(currentFolder) {
  const mainCheckout = findMainCheckout(currentFolder)
  const settings = readSettings(mainCheckout)
  return {
    mainCheckout,
    settings,
    ...findCurrentLeaf(mainCheckout, currentFolder),
  }
}
