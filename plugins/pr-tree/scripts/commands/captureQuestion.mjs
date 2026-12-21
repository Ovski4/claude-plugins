// @ts-check
// pr-tree capture question <folder or files…>: registers the images the agent of the
// current leaf shows with the questions of its report. The report then names each by its
// file name; an image it names without this is refused there.
import path from "node:path"
import {
  listImagesToCapture,
  registerQuestionImages,
} from "../lib/captures.mjs"
import { EXIT_CODE_NOT_USABLE, failOnProblems } from "../lib/commandFailure.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"

/** @type {import("../cli.mjs").Command} */
export const captureQuestionCommand = {
  usage: "pr-tree capture question <folder or image>…",
  argumentCount: 1,
  takesSeveralLastArguments: true,
  run(filesOrFolders, { currentFolder, print }) {
    const { leaf, leafFolder } = openCurrentLeaf(currentFolder)
    const { images, problems } = listImagesToCapture(
      filesOrFolders.map((fileOrFolder) =>
        path.resolve(currentFolder, fileOrFolder),
      ),
    )
    failOnProblems(
      "The images of questions are refused",
      problems,
      EXIT_CODE_NOT_USABLE,
    )
    const files = registerQuestionImages(leafFolder, images)
    print(
      `${files.length} image(s) registered for the questions of the leaf ${leaf.id}: ${files.join(", ")}. In the report, a question shows one by naming it in its "images", by this file name.`,
    )
  },
}
