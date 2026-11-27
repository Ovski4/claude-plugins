// @ts-check
// pr-tree capture before <folder or files…>: registers the "before" captures of the
// current leaf. Refused once the leaf has changed anything: "before" means before
// editing any file.
import path from "node:path"
import {
  listImagesToCapture,
  listReasonsTooLateForBeforeCaptures,
  registerBeforeCaptures,
} from "../lib/captures.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { hasModifiedTrackedFiles } from "../lib/gitFacts.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { listStepsOfLeafKind } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const captureBeforeCommand = {
  usage: "pr-tree capture before <folder or image>…",
  argumentCount: 1,
  takesSeveralLastArguments: true,
  run(filesOrFolders, { currentFolder, print }) {
    const { settings, leaf, leafFolder, worktree, git } =
      openCurrentLeaf(currentFolder)
    const hasCapturesStep = listStepsOfLeafKind(leaf.kind, settings.steps).some(
      (step) => step.id === "captures-before",
    )
    if (!hasCapturesStep)
      throw new CommandFailure(
        `The leaf ${leaf.id} has no "before" captures to take: it is a ${leaf.kind} leaf, or the repo turned the step off.`,
        EXIT_CODE_NOT_USABLE,
      )
    const { images, problems } = listImagesToCapture(
      filesOrFolders.map((fileOrFolder) =>
        path.resolve(currentFolder, fileOrFolder),
      ),
    )
    failOnProblems(
      '"Before" captures are refused',
      [
        ...listReasonsTooLateForBeforeCaptures(
          git.commits.length,
          hasModifiedTrackedFiles(worktree.root),
        ),
        ...problems,
      ],
      EXIT_CODE_NOT_USABLE,
    )
    const { captures } = registerBeforeCaptures(
      leafFolder,
      images,
      worktree.head,
    )
    print(
      `${captures.length} "before" capture(s) registered for the leaf ${leaf.id}, taken before its first changed file: ${captures.map(({ file }) => file).join(", ")}.`,
    )
  },
}
