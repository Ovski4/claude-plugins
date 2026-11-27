// @ts-check
// pr-tree capture before <folder or files…>: registers the "before" captures of the
// current leaf. Refused once the leaf has changed anything: "before" means before
// editing any file.
import path from "node:path"
import {
  listImagesToCapture,
  registerBeforeCaptures,
} from "../lib/captures.mjs"
import { EXIT_CODE_NOT_USABLE, failOnProblems } from "../lib/commandFailure.mjs"
import { hasModifiedTrackedFiles } from "../lib/gitFacts.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"

/** @type {import("../cli.mjs").Command} */
export const captureBeforeCommand = {
  usage: "pr-tree capture before <folder or image>…",
  argumentCount: 1,
  takesSeveralLastArguments: true,
  run(filesOrFolders, { currentFolder, print }) {
    const { leaf, leafFolder, worktree, git } = openCurrentLeaf(currentFolder)
    const { images, problems } = listImagesToCapture(
      filesOrFolders.map((fileOrFolder) =>
        path.resolve(currentFolder, fileOrFolder),
      ),
    )
    failOnProblems(
      '"Before" captures are refused',
      [
        ...(git.commits.length
          ? [
              `the leaf already has ${git.commits.length} commit(s): "before" means before editing any file`,
            ]
          : []),
        ...(hasModifiedTrackedFiles(worktree.root)
          ? [
              'a tracked file is already modified: "before" means before editing any file',
            ]
          : []),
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
