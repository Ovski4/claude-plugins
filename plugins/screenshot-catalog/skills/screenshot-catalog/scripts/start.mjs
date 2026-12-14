// @ts-check
// Usage: node scripts/start.mjs <subject> <label> --source-kind app|storybook|other
//   [--about "<sentence>"] [--source-path <path>]... [--source '<json>']
//   [--application-data '<json>'] [--viewport '<json>'] [--taken-by <path>]
// Opens a capture set BEFORE its screenshots are taken: creates
// <catalog root>/<subject>/<date>-<label>/ and writes its capture.json with what git says now
// (commit, branch, uncommitted files under the source paths), which is what the pictures will
// show. Run from inside the repo; source paths are relative to the current folder.
// - <subject>: the screen or component, kebab-case (`checkout-address-form`).
// - <label>: this set, kebab-case (`before-refactor`).
// - --about: one sentence on what the pictures show. --source-path: a file or folder they are
//   drawn from, repeatable. Both are required the first time a subject is captured, then kept
//   in its subject.json and reused when left out; given again, they replace it.
// - --source: details of what rendered the pictures, e.g. '{"url":"…","served_from":"…"}' for an
//   app, '{"url":"…","story_id":"…"}' for Storybook, '{"description":"…"}' otherwise.
// - --application-data: the data on screen, in the project's own words (organization, user,
//   forced flags). --viewport: '{"width":1440,"height":900,"device_scale_factor":1}'.
// - --taken-by: the script that takes the pictures, or "by hand".
// Prints the folder on its last line: save the PNGs there, then run finish.mjs on it.
// Exit codes: 1 wrong arguments or unreadable settings, 2 not inside a git repo, or inside one
// that has no commit yet.
import fs from "node:fs"
import path from "node:path"
import {
  SCHEMA_VERSION,
  SOURCE_KINDS,
  formatLocalTimeWithOffset,
  isKebabCase,
  listCaptureProblems,
  readSubjectDefaults,
  writeCapture,
  writeSubjectDefaults,
} from "./lib/captureFile.mjs"
import {
  findRepositoryRoot,
  isCatalogIgnoredByGit,
  isOutsideRepository,
  readCatalogRoot,
  toRepositoryPath,
} from "./lib/catalogRoot.mjs"
import {
  parseCommandLine,
  readJsonObjectValue,
  readSingleValue,
} from "./lib/commandLine.mjs"
import { readGitFacts } from "./lib/gitFacts.mjs"

/** @param {string} message */
function exitOnWrongArguments(message) {
  console.error(message)
  console.error(
    'Usage: node start.mjs <subject> <label> --source-kind app|storybook|other [--about "<sentence>"] [--source-path <path>]...',
  )
  process.exit(1)
}

/**
 * @param {string} subjectFolder
 * @param {string} datedLabel `2026-12-14-before-refactor`
 * @returns {string} that folder, or the first of `…-2`, `…-3` that doesn't exist yet
 */
function pickUnusedSetFolder(subjectFolder, datedLabel) {
  let setFolder = path.join(subjectFolder, datedLabel)
  for (let suffix = 2; fs.existsSync(setFolder); suffix += 1) {
    setFolder = path.join(subjectFolder, `${datedLabel}-${suffix}`)
  }
  return setFolder
}

const repositoryRoot = findRepositoryRoot(process.cwd())
if (!repositoryRoot) {
  console.error("Not inside a git repo: a capture is filed with its commit.")
  process.exit(2)
}

let parsedCommandLine
try {
  parsedCommandLine = parseCommandLine(process.argv.slice(2), {
    "--about": 1,
    "--source-kind": 1,
    "--source-path": 1,
    "--source": 1,
    "--application-data": 1,
    "--viewport": 1,
    "--taken-by": 1,
  })
} catch (error) {
  exitOnWrongArguments(/** @type {Error} */ (error).message)
  throw error
}
const { positionals, valuesByOption } = parsedCommandLine
const [subject, label] = positionals
if (positionals.length !== 2 || !isKebabCase(subject) || !isKebabCase(label)) {
  exitOnWrongArguments(
    "Give a subject and a label, both in kebab-case (checkout-address-form before-refactor).",
  )
}

let catalogRoot
try {
  catalogRoot = readCatalogRoot(repositoryRoot)
} catch (error) {
  console.error(/** @type {Error} */ (error).message)
  process.exit(1)
}
const subjectFolder = path.join(catalogRoot, subject)
const subjectDefaults = readSubjectDefaults(subjectFolder)

const about =
  readSingleValue(valuesByOption, "--about") ?? subjectDefaults?.about
const givenSourcePaths = (valuesByOption.get("--source-path") ?? []).map(
  ([sourcePath]) => toRepositoryPath(repositoryRoot, sourcePath),
)
const sourcePaths = givenSourcePaths.length
  ? givenSourcePaths
  : (subjectDefaults?.source_paths ?? [])
const sourceKind = readSingleValue(valuesByOption, "--source-kind")

if (!about)
  exitOnWrongArguments(
    "--about is required the first time a subject is captured.",
  )
if (sourcePaths.length === 0) {
  exitOnWrongArguments(
    "--source-path is required the first time a subject is captured.",
  )
}
const sourcePathsOutsideRepo = sourcePaths.filter(
  (sourcePath) => sourcePath === "" || isOutsideRepository(sourcePath),
)
const missingSourcePaths = sourcePaths.filter(
  (sourcePath) => !fs.existsSync(path.join(repositoryRoot, sourcePath)),
)
if (sourcePathsOutsideRepo.length) {
  exitOnWrongArguments(
    `A source path must be a file or folder inside the repo, not the repo itself: ${sourcePathsOutsideRepo.join(", ")}`,
  )
}
if (missingSourcePaths.length) {
  exitOnWrongArguments(
    `Source path not found: ${missingSourcePaths.join(", ")}`,
  )
}
if (!sourceKind || !SOURCE_KINDS.includes(sourceKind)) {
  exitOnWrongArguments(
    `--source-kind must be one of: ${SOURCE_KINDS.join(", ")}.`,
  )
}

let sourceDetails, applicationData, viewport
try {
  sourceDetails = readJsonObjectValue(valuesByOption, "--source")
  applicationData = readJsonObjectValue(valuesByOption, "--application-data")
  viewport = readJsonObjectValue(valuesByOption, "--viewport")
} catch (error) {
  exitOnWrongArguments(/** @type {Error} */ (error).message)
}

let gitFacts
try {
  gitFacts = readGitFacts(repositoryRoot, sourcePaths)
} catch {
  console.error(
    "git can't name the current commit: a capture is filed with its commit, so the repo needs at least one.",
  )
  process.exit(2)
}

const now = new Date()
const takenAt = formatLocalTimeWithOffset(now)
/** @type {import("./lib/captureFile.mjs").Capture} */
const capture = {
  schema_version: SCHEMA_VERSION,
  taken_at: takenAt,
  about: /** @type {string} */ (about),
  git: { ...gitFacts, source_paths: sourcePaths },
  source: { ...sourceDetails, kind: /** @type {string} */ (sourceKind) },
  ...(applicationData && { application_data: applicationData }),
  ...(viewport && { viewport }),
  ...(valuesByOption.has("--taken-by") && {
    taken_by: readSingleValue(valuesByOption, "--taken-by"),
  }),
}
const captureProblems = listCaptureProblems(capture, { mustListImages: false })
if (captureProblems.length) exitOnWrongArguments(captureProblems.join("\n"))

const setFolder = pickUnusedSetFolder(
  subjectFolder,
  `${takenAt.slice(0, 10)}-${label}`,
)
fs.mkdirSync(setFolder, { recursive: true })
writeCapture(setFolder, capture)
writeSubjectDefaults(subjectFolder, {
  about: /** @type {string} */ (about),
  source_paths: sourcePaths,
})

if (!isCatalogIgnoredByGit(repositoryRoot, catalogRoot)) {
  console.warn(
    `Warning: git does not ignore ${path.relative(repositoryRoot, catalogRoot)}. Screenshots show real data: add it to .gitignore unless committing them is intended.`,
  )
}
if (capture.git.dirty) {
  console.log(
    `${capture.git.dirty_files.length} uncommitted file(s) under the source paths are recorded with the capture.`,
  )
}
console.log("Save the PNGs in this folder, then run finish.mjs on it:")
console.log(setFolder)
