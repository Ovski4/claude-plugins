// @ts-check
// Usage: node scripts/finish.mjs <folder> [--file-about <name> "<sentence>"]...
// Closes a capture set once its screenshots are saved in <folder> (the one start.mjs printed):
// lists the folder's PNG images with their size in capture.json, then checks the whole file.
// Refuses to close the set when a source file is no longer as start.mjs recorded it: nothing
// says whether the pictures were taken before or after that change, so they can't be tied to
// one state of the code.
// - --file-about: what one image shows, when the set's sentence is not enough (repeatable).
// Exit codes: 1 wrong arguments, a folder start.mjs didn't open, no PNG in it, an invalid
// capture.json (each problem is printed), or source files changed since start.mjs.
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
import { computeCaptureVerdict } from "./lib/verdict.mjs"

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
const verdictSinceStart = repositoryRoot
  ? computeCaptureVerdict(repositoryRoot, finishedCapture)
  : null
if (verdictSinceStart?.verdict !== "code unchanged") {
  exitWithProblem(
    [
      "The source files are not as start.mjs recorded them, so these pictures can't be tied to one state of the code:",
      ...(verdictSinceStart?.changedFiles.map((file) => `  ${file}`) ?? []),
      ...(verdictSinceStart?.reason ? [`  ${verdictSinceStart.reason}`] : []),
      ...(repositoryRoot ? [] : ["  the folder is not inside a git repo"]),
      "Open a new set with start.mjs and take them again, without changing the code in between.",
    ].join("\n"),
  )
}
writeCapture(setFolder, finishedCapture)

const subject = path.basename(path.dirname(setFolder))
console.log(
  `Filed ${subject} / ${path.basename(setFolder)}: ${images.length} image(s), on commit ${capture.git.commit.slice(0, 9)}${capture.git.dirty ? " with uncommitted changes" : ""}.`,
)
