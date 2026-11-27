// @ts-check
// pr-tree step <id> start: records that the agent starts a step, so that the step shows
// as running until its proof arrives. It proves nothing.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { appendRun } from "../lib/runs.mjs"
import { listStepsOfLeafKind } from "../lib/stepCatalog.mjs"
import { openLeafOfCurrentBranch } from "./agentCommand.mjs"

/** @type {import("../cli.mjs").Command} */
export const stepCommand = {
  usage: "pr-tree step <step id> start",
  argumentCount: 2,
  run([stepId, mark], { currentFolder, print }) {
    if (mark !== "start")
      throw new CommandFailure(`Usage: ${this.usage}`, EXIT_CODE_NOT_USABLE)
    const { settings, leaf, leafFolder, worktree } =
      openLeafOfCurrentBranch(currentFolder)
    const stepIds = listStepsOfLeafKind(leaf.kind, settings.steps).map(
      (step) => step.id,
    )
    if (!stepIds.includes(stepId))
      throw new CommandFailure(
        `"${stepId}" is not a step of the leaf ${leaf.id}. Its steps: ${stepIds.join(", ")}.`,
        EXIT_CODE_NOT_USABLE,
      )
    appendRun(leafFolder, {
      kind: "marker",
      step: stepId,
      mark: "start",
      at: new Date().toISOString(),
      head: worktree.head,
    })
    print(`Start of ${stepId} recorded for the leaf ${leaf.id}.`)
  },
}
