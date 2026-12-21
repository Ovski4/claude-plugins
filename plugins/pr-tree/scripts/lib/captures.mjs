// @ts-check
// The images an agent registers for its leaf, which the CLI copies into the leaf's
// folder, where they outlive the worktree. The "before" captures of a ui leaf: the
// screens as they are before the agent edits any file, stamped so that their being taken
// before the first change is observed, not claimed. And the images an agent shows with
// the questions of its report.
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { keepProblems } from "./commandFailure.mjs"
import { listRepeatedValues } from "./shape.mjs"

/**
 * @typedef {object} BeforeCaptures the content of captures/before/captures.json
 * @property {string} takenAt when the CLI registered them, ISO 8601 in UTC
 * @property {string} head the commit the worktree was on: the leaf's base, untouched
 * @property {{ file: string, sha256: string }[]} captures `file`: the image's name in
 *   captures/before/
 */

/** Per extension of an image that can be registered, the type a browser is told. */
export const CONTENT_TYPE_OF_IMAGE_EXTENSION =
  /** @type {Record<string, string>} */ ({
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
  })
const IMAGE_EXTENSIONS = Object.keys(CONTENT_TYPE_OF_IMAGE_EXTENSION)
const BEFORE_CAPTURES_FOLDER = "captures/before"
const CAPTURES_FILE = "captures.json"
const QUESTION_IMAGES_FOLDER = "captures/questions"

/** @param {string} file */
const isImage = (file) =>
  IMAGE_EXTENSIONS.includes(path.extname(file).toLowerCase())

/**
 * The images an agent names, one by one or by their folder (searched at every depth).
 * @param {string[]} filesOrFolders absolute paths
 * @returns {{ images: string[], problems: string[] }}
 */
export function listImagesToCapture(filesOrFolders) {
  /** @type {string[]} */
  const images = []
  /** @type {string[]} */
  const problems = []
  for (const fileOrFolder of filesOrFolders) {
    const stats = fs.statSync(fileOrFolder, { throwIfNoEntry: false })
    if (!stats) problems.push(`${fileOrFolder} does not exist`)
    else if (stats.isDirectory())
      images.push(
        ...fs
          .readdirSync(fileOrFolder, { recursive: true, encoding: "utf8" })
          .filter(isImage)
          .sort()
          .map((image) => path.join(fileOrFolder, image)),
      )
    else if (isImage(fileOrFolder)) images.push(fileOrFolder)
    else
      problems.push(
        `${fileOrFolder} is not an image (${IMAGE_EXTENSIONS.join(", ")})`,
      )
  }
  const imageNames = images.map((image) => path.basename(image))
  const repeatedNames = listRepeatedValues(imageNames)
  if (!images.length && !problems.length) problems.push("no image was found")
  if (repeatedNames.length)
    problems.push(
      `several images share a name, and captures are kept by name: ${repeatedNames.join(", ")}`,
    )
  return { images, problems }
}

/**
 * Why "before" captures can no longer be taken: "before" means before the agent edits
 * any file of the leaf.
 * @param {number} commitCount the leaf's own commits
 * @param {boolean} hasUncommittedEdit whether a tracked file of the worktree is modified
 * @returns {string[]} [] while the leaf is untouched
 */
export const listReasonsTooLateForBeforeCaptures = (
  commitCount,
  hasUncommittedEdit,
) =>
  keepProblems([
    commitCount > 0 &&
      `the leaf already has ${commitCount} commit(s): "before" means before editing any file`,
    hasUncommittedEdit &&
      'a tracked file is already modified: "before" means before editing any file',
  ])

/**
 * Copies the images into the leaf's folder, in place of any earlier "before" captures.
 * @param {string} leafFolder
 * @param {string[]} images absolute paths, each with its own name
 * @param {string} head the commit the worktree is on
 * @returns {BeforeCaptures}
 */
export function registerBeforeCaptures(leafFolder, images, head) {
  // Every image is read before the earlier captures are removed: a failure on one of
  // them, or images given from the captures folder itself, must not lose the proof.
  const imagesRead = images.map((image) => ({
    file: path.basename(image),
    content: fs.readFileSync(image),
  }))
  const capturesFolder = path.join(leafFolder, BEFORE_CAPTURES_FOLDER)
  fs.rmSync(capturesFolder, { recursive: true, force: true })
  fs.mkdirSync(capturesFolder, { recursive: true })
  /** @type {BeforeCaptures} */
  const beforeCaptures = {
    takenAt: new Date().toISOString(),
    head,
    captures: imagesRead.map(({ file, content }) => {
      fs.writeFileSync(path.join(capturesFolder, file), content)
      return {
        file,
        sha256: createHash("sha256").update(content).digest("hex"),
      }
    }),
  }
  fs.writeFileSync(
    path.join(capturesFolder, CAPTURES_FILE),
    JSON.stringify(beforeCaptures, null, 2),
  )
  return beforeCaptures
}

/**
 * @param {string} leafFolder
 * @returns {BeforeCaptures | null} null when no capture was registered for the leaf
 */
export function readBeforeCaptures(leafFolder) {
  const capturesFile = path.join(
    leafFolder,
    BEFORE_CAPTURES_FOLDER,
    CAPTURES_FILE,
  )
  return fs.existsSync(capturesFile)
    ? JSON.parse(fs.readFileSync(capturesFile, "utf8"))
    : null
}

/**
 * @param {string} leafFolder
 * @param {string} file an image's name, as a request gives it
 * @returns {string | null} where the registered "before" capture of that name is kept;
 *   null when the leaf has no capture registered under it, whatever the name holds
 */
export function locateBeforeCapture(leafFolder, file) {
  const isRegistered = readBeforeCaptures(leafFolder)?.captures.some(
    (capture) => capture.file === file,
  )
  return isRegistered
    ? path.join(leafFolder, BEFORE_CAPTURES_FOLDER, file)
    : null
}

/**
 * Copies the images an agent shows with its questions into the leaf's folder, beside
 * those registered earlier: an image whose name is registered already takes its place.
 * @param {string} leafFolder
 * @param {string[]} images absolute paths, each with its own name
 * @returns {string[]} the names the images are registered under
 */
export function registerQuestionImages(leafFolder, images) {
  const imagesFolder = path.join(leafFolder, QUESTION_IMAGES_FOLDER)
  fs.mkdirSync(imagesFolder, { recursive: true })
  return images.map((image) => {
    const file = path.basename(image)
    // Read whole, then written: an image given from the folder itself is kept.
    fs.writeFileSync(path.join(imagesFolder, file), fs.readFileSync(image))
    return file
  })
}

/**
 * @param {string} leafFolder
 * @returns {string[]} the names of the images registered for the leaf's questions; none
 *   when its agent registered none
 */
export function listQuestionImages(leafFolder) {
  const imagesFolder = path.join(leafFolder, QUESTION_IMAGES_FOLDER)
  return fs.existsSync(imagesFolder) ? fs.readdirSync(imagesFolder).sort() : []
}

/**
 * @param {string} leafFolder
 * @param {string} file an image's name, as a request gives it
 * @returns {string | null} where the image of that name registered for the leaf's
 *   questions is kept; null when none is registered under it, whatever the name holds
 */
export const locateQuestionImage = (leafFolder, file) =>
  listQuestionImages(leafFolder).includes(file)
    ? path.join(leafFolder, QUESTION_IMAGES_FOLDER, file)
    : null
