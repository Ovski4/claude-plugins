// @ts-check
// pr-tree run <setup|checks>: runs the commands the settings give for the leaf's package
// and records the run. The agent passes no command of its own.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import {
  buildPortPlaceholders,
  findTestFilesOfTouchedArea,
  quoteForShell,
} from "../lib/commandPlaceholders.mjs"
import { listTrackedFiles } from "../lib/gitFacts.mjs"
import {
  appendRun,
  findFailedCommand,
  runConfiguredCommands,
} from "../lib/runs.mjs"
import { openLeafOfCurrentBranch } from "./agentCommand.mjs"

const COMMAND_STEPS = /** @type {const} */ (["setup", "checks"])
const EXIT_CODE_A_COMMAND_FAILED = 1

/** @type {import("../cli.mjs").Command} */
export const runCommand = {
  usage: "pr-tree run <setup|checks>",
  argumentCount: 1,
  run([stepArgument], { currentFolder, print }) {
    const step = COMMAND_STEPS.find((each) => each === stepArgument)
    if (!step)
      throw new CommandFailure(`Usage: ${this.usage}`, EXIT_CODE_NOT_USABLE)
    const { mainCheckout, settings, leaf, launch, leafFolder, worktree, git } =
      openLeafOfCurrentBranch(currentFolder)
    const packageSettings = settings.packages[leaf.package]
    if (!packageSettings)
      throw new CommandFailure(
        `The leaf ${leaf.id} is of the package "${leaf.package}", which the settings do not declare. Packages: ${Object.keys(settings.packages).join(", ") || "none"}.`,
        EXIT_CODE_NOT_USABLE,
      )
    const existingChangedPaths = git.changedFiles
      .filter((changedFile) => changedFile.change !== "deleted")
      .map((changedFile) => changedFile.path)
    const run = runConfiguredCommands({
      step,
      commands: packageSettings[step],
      placeholderValues: {
        mainCheckout,
        package: leaf.package,
        files: quoteForShell(existingChangedPaths),
        testFiles: quoteForShell(
          findTestFilesOfTouchedArea(
            git.changedFiles,
            listTrackedFiles(worktree.root),
          ),
        ),
        slot: String(launch.slot),
        ...buildPortPlaceholders(settings.agentSlots.ports, launch.slot),
      },
      folder: worktree.root,
      head: worktree.head,
      print,
    })
    appendRun(leafFolder, run)
    const failedCommand = findFailedCommand(run)
    if (failedCommand)
      throw new CommandFailure(
        `${step} failed and was recorded: "${failedCommand.command}" ended with code ${failedCommand.exitCode}. Fix it, then run pr-tree run ${step} again.`,
        EXIT_CODE_A_COMMAND_FAILED,
      )
    const skippedCount = run.commands.filter(({ skipped }) => skipped).length
    print(
      `${step} recorded on ${worktree.head.slice(0, 9)}: ${run.commands.length - skippedCount} command(s) passed, ${skippedCount} skipped.${
        step === "checks"
          ? " A commit made after this run makes it stale: run it again before pr-tree gate."
          : ""
      }`,
    )
  },
}
