// @ts-check
// Usage: node scripts/finish.mjs <folder> [--file-about <name> "<sentence>"]...
// Closes a capture set once its screenshots are saved in <folder> (the one start.mjs printed):
// lists the folder's PNG images with their size in capture.json, then checks the whole file.
// Refuses to close the set when its source is no longer as start.mjs recorded it (a source file,
// or for a Figma export the node): nothing says whether the pictures were taken before or after
// that change, so they can't be tied to one state of it. A Figma export needs FIGMA_TOKEN. Not
// checked for pictures taken earlier (start.mjs --taken-at): the source has moved on since,
// and what they show was settled by the commit given then.
// - --file-about: what one image shows, when the set's sentence is not enough (repeatable).
// Exit codes: 1 wrong arguments, a folder start.mjs didn't open, no PNG in it, an invalid
// capture.json (each problem is printed), or a source that changed since start.mjs.
import fs from "node:fs"
import path from "node:path"
import {
  CAPTURE_FILE_NAME,
  listCaptureProblems,
  readCapture,
  writeCapture,
} from "./lib/captureFile.mjs"
import { findRepositoryRoot } from "./lib/catalogRoot.mjs"
import { parseCommandLine } from "./lib/commandLine.mjs"
import { readPngSize } from "./lib/pngSize.mjs"
import { isSourceUnchanged, judgeCapture } from "./lib/verdict.mjs"

/** @param {string} message */
function exitWithProblem(message) {
  console.error(message)
  process.exit(1)
}

let parsedCommandLine
try {
  parsedCommandLine = parseCommandLine(process.argv.slice(2), {
    "--file-about": 2,
  })
} catch (error) {
  exitWithProblem(/** @type {Error} */ (error).message)
  throw error
}
const { positionals, valuesByOption } = parsedCommandLine
if (positionals.length !== 1) {
  exitWithProblem(
    'Usage: node finish.mjs <folder> [--file-about <name> "<sentence>"]...',
  )
}
const setFolder = path.resolve(positionals[0])
const capture = fs.existsSync(setFolder) ? readCapture(setFolder) : null
if (!capture) {
  exitWithProblem(
    `No ${CAPTURE_FILE_NAME} in ${setFolder}: open the capture set with start.mjs first.`,
  )
  throw new Error("unreachable")
}

const aboutByImageName = new Map(
  (valuesByOption.get("--file-about") ?? []).map(([name, about]) => [
    name,
    about,
  ]),
)
const images = fs
  .readdirSync(setFolder)
  .filter((name) => name.toLowerCase().endsWith(".png"))
  .sort()
  .flatMap((name) => {
    const size = readPngSize(path.join(setFolder, name))
    if (!size) {
      console.warn(`Warning: ${name} is not a PNG image, left out.`)
      return []
    }
    const about = aboutByImageName.get(name)
    return [{ name, ...size, ...(about && { about }) }]
  })

const unknownImageNames = [...aboutByImageName.keys()].filter(
  (name) => !images.some((image) => image.name === name),
)
if (unknownImageNames.length) {
  exitWithProblem(
    `--file-about names an image that is not in the folder: ${unknownImageNames.join(", ")}`,
  )
}

const finishedCapture = { ...capture, files: images }
const captureProblems = listCaptureProblems(finishedCapture, {
  mustListImages: true,
})
if (captureProblems.length) {
  exitWithProblem(
    [
      `${path.join(setFolder, CAPTURE_FILE_NAME)} is not valid:`,
      ...captureProblems,
    ].join("\n"),
  )
}

const repositoryRoot = findRepositoryRoot(setFolder)
const verdictSinceStart =
  repositoryRoot && !capture.imported_at
    ? await judgeCapture(
        repositoryRoot,
        finishedCapture,
        process.env.FIGMA_TOKEN,
      )
    : null
const isTiedToOneStateOfItsSource =
  capture.imported_at !== undefined ||
  (verdictSinceStart !== null && isSourceUnchanged(verdictSinceStart))
if (!isTiedToOneStateOfItsSource) {
  exitWithProblem(
    [
      "The source is not as start.mjs recorded it, so these pictures can't be tied to one state of it:",
      ...(verdictSinceStart?.changedFiles.map((file) => `  ${file}`) ?? []),
      ...(verdictSinceStart?.verdict === "design changed"
        ? ["  the Figma node draws something else now"]
        : []),
      ...(verdictSinceStart?.reason ? [`  ${verdictSinceStart.reason}`] : []),
      ...(repositoryRoot ? [] : ["  the folder is not inside a git repo"]),
      "Open a new set with start.mjs and take them again, without changing the source in between.",
    ].join("\n"),
  )
}
writeCapture(setFolder, finishedCapture)

const subject = path.basename(path.dirname(setFolder))
const filedFrom = capture.git
  ? `on commit ${capture.git.commit.slice(0, 9)}${capture.git.dirty ? " with uncommitted changes" : ""}`
  : `from Figma node ${capture.source.node_name ?? capture.source.node_id}`
console.log(
  `Filed ${subject} / ${path.basename(setFolder)}: ${images.length} image(s), ${filedFrom}.`,
)
