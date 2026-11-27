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
  FINDINGS_STEPS,
} from "../lib/findings.mjs"
import { readFileToRegister } from "../lib/jsonFiles.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { listStepsOfLeafKind } from "../lib/stepCatalog.mjs"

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
    if (
      !listStepsOfLeafKind(leaf.kind, settings.steps).some(
        (each) => each.id === step,
      )
    )
      throw new CommandFailure(
        `The repo turned the step ${step} off: the leaf ${leaf.id} has no findings to register for it.`,
        EXIT_CODE_NOT_USABLE,
      )
    const fileText = readFileToRegister(path.resolve(currentFolder, file))
    const { problems, findingsFile } = checkFindingsText(fileText, step, git)
    failOnProblems(`${file} is refused`, problems, EXIT_CODE_RULE_BROKEN)
    acceptFindings(leafFolder, step, fileText)
    const { kept, skipped, questions } = countFindingsByDecision(
      /** @type {import("../lib/findings.mjs").FindingsFile} */ (findingsFile),
    )
    print(
      `Findings of ${step} accepted for the leaf ${leaf.id}: ${kept} kept, one commit each; ${skipped} skipped; ${questions} left as a question.${
        kept
          ? " Their commits came after the checks: run pr-tree run checks again before pr-tree gate."
          : ""
      }`,
    )
  },
}
