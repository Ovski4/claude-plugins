// @ts-check
// Step "captures-before" of a ui leaf: the screens as they are before the leaf changes
// anything, registered by `pr-tree capture before`, which refuses them afterwards.
import { UNDECIDED } from "./stepOutcome.mjs"

/**
 * Done when at least one capture is registered.
 * Facts: `captures` (the image names), `head` (the commit they were taken on).
 * @type {import("./stepOutcome.mjs").StepRule}
 */
export function evaluateCapturesBefore({ beforeCaptures }) {
  if (!beforeCaptures?.captures.length) return UNDECIDED
  return {
    state: "done",
    at: beforeCaptures.takenAt,
    facts: {
      captures: beforeCaptures.captures.map((capture) => capture.file),
      head: beforeCaptures.head,
    },
  }
}
