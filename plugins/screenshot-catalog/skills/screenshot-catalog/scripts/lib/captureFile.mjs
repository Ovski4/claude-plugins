// @ts-check
// `capture.json`, the file that says what the screenshots of one folder show, and `subject.json`,
// which keeps a subject's sentence and source paths for its later captures.
import fs from "node:fs"
import path from "node:path"

export const CAPTURE_FILE_NAME = "capture.json"
export const SUBJECT_FILE_NAME = "subject.json"
export const SCHEMA_VERSION = 1
/** What rendered the pictures: a running application, a Storybook story, anything else. */
export const SOURCE_KINDS = ["app", "storybook", "other"]

/**
 * @typedef {{ name: string, width: number, height: number, about?: string }} CapturedImage
 * @typedef {{
 *   schema_version: number,
 *   taken_at: string,
 *   about: string,
 *   git: import("./gitFacts.mjs").GitFacts & { source_paths: string[] },
 *   source: { kind: string, [detail: string]: unknown },
 *   application_data?: Record<string, unknown>,
 *   viewport?: Record<string, unknown>,
 *   taken_by?: string,
 *   files?: CapturedImage[],
 * }} Capture
 *   `files` is absent between start.mjs and finish.mjs: the pictures are being taken.
 * @typedef {{ about: string, source_paths: string[] }} SubjectDefaults
 */

/** @param {string} name a subject or a label */
export function isKebabCase(name) {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)
}

/**
 * @param {Date} date
 * @returns {string} the local time with its offset: `2026-12-14T10:18:00+01:00`
 */
export function formatLocalTimeWithOffset(date) {
  const pad = (/** @type {number} */ value) => String(value).padStart(2, "0")
  const offsetMinutes = -date.getTimezoneOffset()
  const offsetSign = offsetMinutes < 0 ? "-" : "+"
  const offset = `${offsetSign}${pad(Math.floor(Math.abs(offsetMinutes) / 60))}:${pad(Math.abs(offsetMinutes) % 60)}`
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${offset}`
  )
}

/**
 * @param {string} folder
 * @returns {Capture | null} null when the folder has no `capture.json`
 */
export function readCapture(folder) {
  const captureFile = path.join(folder, CAPTURE_FILE_NAME)
  if (!fs.existsSync(captureFile)) return null
  return JSON.parse(fs.readFileSync(captureFile, "utf8"))
}

/**
 * @param {string} folder
 * @param {Capture} capture
 */
export function writeCapture(folder, capture) {
  fs.writeFileSync(
    path.join(folder, CAPTURE_FILE_NAME),
    `${JSON.stringify(capture, null, 2)}\n`,
  )
}

/**
 * @param {string} subjectFolder
 * @returns {SubjectDefaults | null}
 */
export function readSubjectDefaults(subjectFolder) {
  const subjectFile = path.join(subjectFolder, SUBJECT_FILE_NAME)
  if (!fs.existsSync(subjectFile)) return null
  return JSON.parse(fs.readFileSync(subjectFile, "utf8"))
}

/**
 * @param {string} subjectFolder
 * @param {SubjectDefaults} subjectDefaults
 */
export function writeSubjectDefaults(subjectFolder, subjectDefaults) {
  fs.writeFileSync(
    path.join(subjectFolder, SUBJECT_FILE_NAME),
    `${JSON.stringify(subjectDefaults, null, 2)}\n`,
  )
}

/** @param {unknown} value */
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== ""
}

/** @param {unknown} value */
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * @param {Capture} capture
 * @param {{ mustListImages: boolean }} options `mustListImages` once the pictures are taken
 * @returns {string[]} every rule the capture breaks, one sentence each; empty when it is valid
 */
export function listCaptureProblems(capture, { mustListImages }) {
  const problems = []
  if (capture.schema_version !== SCHEMA_VERSION) {
    problems.push(`schema_version must be ${SCHEMA_VERSION}.`)
  }
  if (
    !isNonEmptyString(capture.taken_at) ||
    isNaN(Date.parse(capture.taken_at))
  ) {
    problems.push("taken_at must be a date and time.")
  }
  if (!isNonEmptyString(capture.about)) {
    problems.push("about must say in one sentence what the pictures show.")
  }
  if (!isPlainObject(capture.git) || !isNonEmptyString(capture.git.commit)) {
    problems.push("git.commit is missing.")
  }
  const sourcePaths = capture.git?.source_paths
  if (
    !Array.isArray(sourcePaths) ||
    sourcePaths.length === 0 ||
    !sourcePaths.every(isNonEmptyString)
  ) {
    problems.push(
      "git.source_paths must name at least one file or folder the pictures are drawn from.",
    )
  }
  if (!Array.isArray(capture.git?.dirty_files)) {
    problems.push("git.dirty_files is missing.")
  }
  if (!SOURCE_KINDS.includes(capture.source?.kind)) {
    problems.push(`source.kind must be one of: ${SOURCE_KINDS.join(", ")}.`)
  }
  for (const optionalObject of /** @type {const} */ ([
    "application_data",
    "viewport",
  ])) {
    if (
      capture[optionalObject] !== undefined &&
      !isPlainObject(capture[optionalObject])
    ) {
      problems.push(`${optionalObject} must be an object.`)
    }
  }
  if (
    mustListImages &&
    !(Array.isArray(capture.files) && capture.files.length)
  ) {
    problems.push("files must list at least one PNG image.")
  }
  return problems
}
