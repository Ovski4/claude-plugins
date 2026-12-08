// @ts-check
// pr-tree findings <simplify|review> <file>: checks the findings file the agent wrote
// and keeps it as the proof of the step, or lists every rule it breaks.
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import {
  acceptFindings,
  checkFindingsText,
  countFindingsByDecision,
  describeFindingsCounts,
  FINDINGS_STEPS,
  readAcceptedFindings,
} from "../lib/findings.mjs"
import { readFileToRegister } from "../lib/jsonFiles.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { listStepIdsOfLeaf } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const findingsCommand = {
  usage: "pr-tree findings <simplify|review> <file>",
  argumentCount: 2,
  argumentChoices: [FINDINGS_STEPS, null],
  run([stepArgument, file], { currentFolder, print }) {
    const step = /** @type {import("../lib/findings.mjs").FindingsStep} */ (
      stepArgument
    )
    const { settings, leaf, leafFolder, git } = openCurrentLeaf(currentFolder)
    if (!listStepIdsOfLeaf(leaf, settings).includes(step))
      throw new CommandFailure(
        `The repo turned the step ${step} off: the leaf ${leaf.id} has no findings to register for it.`,
        EXIT_CODE_NOT_USABLE,
      )
    const fileText = readFileToRegister(path.resolve(currentFolder, file))
    const otherStep =
      /** @type {import("../lib/findings.mjs").FindingsStep} */ (
        FINDINGS_STEPS.find((each) => each !== step)
      )
    const { problems, findingsFile } = checkFindingsText(
      fileText,
      step,
      git,
      readAcceptedFindings(leafFolder, otherStep)?.findingsFile,
      readAcceptedFindings(leafFolder, step)?.findingsFile,
    )
    failOnProblems(`${file} is refused`, problems, EXIT_CODE_RULE_BROKEN)
    const keptFile = /** @type {import("../lib/findings.mjs").FindingsFile} */ (
      findingsFile
    )
    // What is kept holds the earlier findings too when the file reviews only what came
    // since the last accepted one.
    acceptFindings(leafFolder, step, `${JSON.stringify(keptFile, null, 2)}\n`)
    const counts = countFindingsByDecision(keptFile)
    print(
      `Findings of ${step} accepted for the leaf ${leaf.id}: ${describeFindingsCounts(counts)}.${
        counts.kept
          ? " If a commit came after the last pr-tree run checks, run it again before pr-tree gate."
          : ""
      }`,
    )
  },
}
