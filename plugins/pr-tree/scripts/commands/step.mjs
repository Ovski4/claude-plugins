// @ts-check
// pr-tree step <id> start: records that the agent starts a step, so that the step shows
// as running until its proof arrives. It proves nothing.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { appendStepMarker } from "../lib/runs.mjs"
import { listStepsOfLeafKind } from "../lib/stepCatalog.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"

/** @type {import("../cli.mjs").Command} */
export const stepCommand = {
  usage: "pr-tree step <step id> start",
  argumentCount: 2,
  argumentChoices: [null, ["start"]],
  run([stepId], { currentFolder, print }) {
    const { settings, leaf, leafFolder, worktree } =
      openCurrentLeaf(currentFolder)
    // A start marker only serves a step an agent does and a file proves: the others
    // show as running from what Git, GitHub or a command run says.
    const stepIds = listStepsOfLeafKind(leaf.kind, settings.steps)
      .filter((step) => step.doneBy === "agent" && step.proof === "file")
      .map((step) => step.id)
    if (!stepIds.includes(stepId))
      throw new CommandFailure(
        `"${stepId}" is not a step the agent of the leaf ${leaf.id} marks the start of. Those are: ${stepIds.join(", ")}.`,
        EXIT_CODE_NOT_USABLE,
      )
    appendStepMarker(leafFolder, stepId, worktree.head)
    print(`Start of ${stepId} recorded for the leaf ${leaf.id}.`)
  },
}
