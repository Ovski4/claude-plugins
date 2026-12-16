// @ts-check
// pr-tree run <setup|checks|smoke>: runs the commands the settings give (setup: those of
// the leaf's package; checks: those of each package the leaf changed a file of, on its
// own files) or the command the plan gives for the leaf (smoke), and records the run.
// The agent passes no command of its own.
import fs from "node:fs"
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_CONFIGURED_COMMAND_FAILED,
  EXIT_CODE_NOT_USABLE,
} from "../lib/commandFailure.mjs"
import {
  buildPlaceholderValues,
  groupChangedFilesByPackage,
  listUnknownPlaceholders,
} from "../lib/commandPlaceholders.mjs"
import { hasModifiedTrackedFiles, listTrackedFiles } from "../lib/gitFacts.mjs"
import {
  appendRun,
  COMMAND_STEPS,
  findFailedCommand,
  runConfiguredCommands,
} from "../lib/runs.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { joinOrNone } from "../lib/shape.mjs"
import { listStepIdsOfLeaf } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const runCommand = {
  usage: "pr-tree run <setup|checks|smoke>",
  argumentCount: 1,
  argumentChoices: [COMMAND_STEPS],
  run([stepArgument], { currentFolder, print }) {
    const step = /** @type {import("../lib/runs.mjs").CommandStep} */ (
      stepArgument
    )
    const { mainCheckout, settings, leaf, launch, leafFolder, worktree, git } =
      openCurrentLeaf(currentFolder)
    const packageSettings = settings.packages[leaf.package]
    if (!packageSettings)
      throw new CommandFailure(
        `The leaf ${leaf.id} is of the package "${leaf.package}", which the settings do not declare. Packages: ${joinOrNone(Object.keys(settings.packages))}.`,
        EXIT_CODE_NOT_USABLE,
      )
    if (!listStepIdsOfLeaf(leaf, settings).includes(step))
      throw new CommandFailure(
        step === "smoke" && !leaf.smokeRun
          ? `The plan gives no smoke command for the leaf ${leaf.id}: it has no smoke step.`
          : `The settings turn the step "${step}" off: the leaf ${leaf.id} has nothing to run for it.`,
        EXIT_CODE_NOT_USABLE,
      )
    const unknownPlaceholders = listUnknownPlaceholders(
      (step === "smoke" && leaf.smokeRun) || "",
      Object.keys(settings.agentSlots.ports),
    )
    if (unknownPlaceholders.length)
      throw new CommandFailure(
        `The smoke command of the leaf ${leaf.id} has a placeholder nothing replaces: {${unknownPlaceholders.join("}, {")}}. The plan must be corrected: "${leaf.smokeRun}".`,
        EXIT_CODE_NOT_USABLE,
      )
    // The setup prepares the worktree; the other runs prove what a commit holds.
    const isRecordedForCommit = step !== "setup"
    if (isRecordedForCommit && hasModifiedTrackedFiles(worktree.root))
      throw new CommandFailure(
        `A tracked file holds an edit that is not committed. A run of ${step} is recorded for the commit the worktree is on, so it must run on what that commit holds: commit the edit or discard it, then run pr-tree run ${step} again.`,
        EXIT_CODE_NOT_USABLE,
      )
    const trackedFiles = listTrackedFiles(worktree.root)
    const buildValuesForPackage = (
      /** @type {string} */ packageName,
      /** @type {import("../lib/gitFacts.mjs").ChangedFile[]} */ changedFiles,
    ) =>
      buildPlaceholderValues({
        mainCheckout,
        packageName,
        changedFiles,
        trackedFiles,
        readTrackedFile: (trackedFile) =>
          fs.readFileSync(path.join(worktree.root, trackedFile), "utf8"),
        slot: launch.slot,
        firstPorts: settings.agentSlots.ports,
      })
    const valuesForWholeDiff = buildValuesForPackage(
      leaf.package,
      git.changedFiles,
    )
    const run = runConfiguredCommands({
      step,
      commands:
        step === "smoke"
          ? [
              {
                command: /** @type {string} */ (leaf.smokeRun),
                placeholderValues: valuesForWholeDiff,
              },
            ]
          : step === "setup"
            ? packageSettings.setup.map((command) => ({
                command,
                placeholderValues: valuesForWholeDiff,
              }))
            : // A package's lint or tests run on a file of another package judge it
              // by the wrong rules: each package checks its own files.
              groupChangedFilesByPackage(
                git.changedFiles,
                settings.packages,
                leaf.package,
              ).flatMap(({ packageName, changedFiles }) => {
                const placeholderValues = buildValuesForPackage(
                  packageName,
                  changedFiles,
                )
                return settings.packages[packageName].checks.map((command) => ({
                  command,
                  placeholderValues,
                }))
              }),
      folder: worktree.root,
      head: worktree.head,
      print,
    })
    appendRun(leafFolder, run)
    const failedCommand = findFailedCommand(run)
    if (failedCommand)
      throw new CommandFailure(
        `${step} failed and was recorded: "${failedCommand.command}" ${
          failedCommand.exitCode === null
            ? "was stopped before it ended"
            : `ended with code ${failedCommand.exitCode}`
        }. Fix it, then run pr-tree run ${step} again.`,
        EXIT_CODE_CONFIGURED_COMMAND_FAILED,
      )
    const skippedCount = run.commands.filter(({ skipped }) => skipped).length
    print(
      `${step} recorded on ${worktree.head.slice(0, 9)}: ${run.commands.length - skippedCount} command(s) passed, ${skippedCount} skipped.${
        isRecordedForCommit
          ? " A commit made after this run makes it stale: run it again before pr-tree gate."
          : ""
      }`,
    )
  },
}
