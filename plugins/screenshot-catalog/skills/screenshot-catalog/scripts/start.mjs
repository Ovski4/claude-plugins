// @ts-check
// Usage: node scripts/start.mjs <subject> <label> --source-kind app|storybook|figma|other
//   [--about "<sentence>"] [--source-path <path>]... [--figma-url <link>] [--source '<json>']
//   [--application-data '<json>'] [--viewport '<json>'] [--taken-by <path>]
//   [--taken-at <time> --commit <hash> [--branch <name>]]
// Opens a capture set BEFORE its screenshots are taken: creates
// <catalog root>/<subject>/<date>-<label>/ and writes its capture.json with what git says now
// (commit, branch, uncommitted files under the source paths), which is what the pictures will
// show. For a Figma export (--source-kind figma) it records instead a fingerprint of the node
// the pictures are exported from, read from Figma with FIGMA_TOKEN. Run from inside the repo;
// source paths are relative to the current folder.
// - <subject>: the screen or component, kebab-case (`checkout-address-form`).
// - <label>: this set, kebab-case (`before-refactor`).
// - --about: one sentence on what the pictures show. --source-path: a file or folder they are
//   drawn from, repeatable. --figma-url: for a Figma export, the link of the node, in place of
//   source paths. Each is required the first time a subject is captured, then kept in its
//   subject.json and reused when left out; given again, it replaces it.
// - --source: details of what rendered the pictures, e.g. '{"url":"…","served_from":"…"}' for an
//   app, '{"url":"…","story_id":"…"}' for Storybook, '{"description":"…"}' otherwise.
// - --application-data: the data on screen, in the project's own words (organization, user,
//   forced flags). --viewport: '{"width":1440,"height":900,"device_scale_factor":1}'.
// - --taken-by: the script that takes the pictures, or "by hand".
// - --taken-at and --commit, together: files pictures taken EARLIER, at that time (ISO, with
//   its offset), on that commit with no uncommitted change under the source paths. Only for
//   pictures whose commit and clean tree are known for sure: the set is recorded as if git had
//   been read then. --branch: the branch they were taken on. Not for a Figma export.
// Prints the folder on its last line: save the PNGs there, then run finish.mjs on it.
// Exit codes: 1 wrong arguments or unreadable settings, 2 not inside a git repo, or inside one
// that has no commit yet, 3 Figma could not be read (no FIGMA_TOKEN, token refused, node gone).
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
import {
  parseFigmaNodeUrl,
  readFigmaNodeFingerprint,
} from "./lib/figmaNode.mjs"
import {
  listPathsMissingAtCommit,
  readGitFacts,
  resolveCommit,
} from "./lib/gitFacts.mjs"

/** @param {string} message */
function exitOnWrongArguments(message) {
  console.error(message)
  console.error(
    'Usage: node start.mjs <subject> <label> --source-kind app|storybook|figma|other [--about "<sentence>"] [--source-path <path>]... [--figma-url <link>]',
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

const repositoryRootOrNull = findRepositoryRoot(process.cwd())
if (!repositoryRootOrNull) {
  console.error("Not inside a git repo: a capture is filed with its commit.")
  process.exit(2)
}
const repositoryRoot = repositoryRootOrNull

let parsedCommandLine
try {
  parsedCommandLine = parseCommandLine(process.argv.slice(2), {
    "--about": 1,
    "--source-kind": 1,
    "--source-path": 1,
    "--figma-url": 1,
    "--source": 1,
    "--application-data": 1,
    "--viewport": 1,
    "--taken-by": 1,
    "--taken-at": 1,
    "--commit": 1,
    "--branch": 1,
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

const sourceKind = readSingleValue(valuesByOption, "--source-kind")
if (!sourceKind || !SOURCE_KINDS.includes(sourceKind)) {
  exitOnWrongArguments(
    `--source-kind must be one of: ${SOURCE_KINDS.join(", ")}.`,
  )
}
const isFigmaExport = sourceKind === "figma"
const givenTakenAt = readSingleValue(valuesByOption, "--taken-at")
const givenCommit = readSingleValue(valuesByOption, "--commit")
const isImportOfEarlierPictures =
  givenTakenAt !== undefined || givenCommit !== undefined
if (isImportOfEarlierPictures) {
  if (givenTakenAt === undefined || givenCommit === undefined) {
    exitOnWrongArguments("--taken-at and --commit go together.")
  }
  if (isFigmaExport) {
    exitOnWrongArguments(
      "--taken-at and --commit file earlier pictures of code, not Figma exports.",
    )
  }
} else if (valuesByOption.has("--branch")) {
  exitOnWrongArguments("--branch goes with --taken-at and --commit only.")
}
const takenAtDate = givenTakenAt ? new Date(givenTakenAt) : new Date()
if (
  givenTakenAt !== undefined &&
  (!/[zZ]|[+-]\d{2}:\d{2}$/.test(givenTakenAt) ||
    isNaN(takenAtDate.getTime()) ||
    takenAtDate.getTime() > Date.now())
) {
  exitOnWrongArguments(
    `--taken-at must be a past time with its offset, like 2026-11-25T11:46:35Z: ${givenTakenAt}`,
  )
}
const about =
  readSingleValue(valuesByOption, "--about") ?? subjectDefaults?.about
if (!about)
  exitOnWrongArguments(
    "--about is required the first time a subject is captured.",
  )

/** @type {Record<string, unknown> | undefined} */
let sourceDetails
/** @type {Record<string, unknown> | undefined} */
let applicationData
/** @type {Record<string, unknown> | undefined} */
let viewport
try {
  sourceDetails = readJsonObjectValue(valuesByOption, "--source")
  applicationData = readJsonObjectValue(valuesByOption, "--application-data")
  viewport = readJsonObjectValue(valuesByOption, "--viewport")
} catch (error) {
  exitOnWrongArguments(/** @type {Error} */ (error).message)
}

/** @type {Pick<import("./lib/captureFile.mjs").Capture, "git" | "source">} */
const sourceOfPictures = isFigmaExport
  ? await readFigmaSource()
  : readCodeSource()
/** @type {import("./lib/captureFile.mjs").SubjectDefaults} */
const nextSubjectDefaults = isFigmaExport
  ? {
      about: /** @type {string} */ (about),
      figma_url: /** @type {string} */ (sourceOfPictures.source.url),
    }
  : {
      about: /** @type {string} */ (about),
      source_paths: sourceOfPictures.git?.source_paths,
    }

/**
 * The node the pictures are exported from, and its fingerprint now.
 * @returns {Promise<Pick<import("./lib/captureFile.mjs").Capture, "source">>}
 */
async function readFigmaSource() {
  if (valuesByOption.has("--source-path")) {
    exitOnWrongArguments(
      "A Figma export is drawn from no code: give --figma-url, not --source-path.",
    )
  }
  const figmaUrl =
    readSingleValue(valuesByOption, "--figma-url") ?? subjectDefaults?.figma_url
  if (!figmaUrl) {
    exitOnWrongArguments(
      "--figma-url is required the first time a Figma subject is captured.",
    )
  }
  const figmaNode = parseFigmaNodeUrl(/** @type {string} */ (figmaUrl))
  if (!figmaNode) {
    exitOnWrongArguments(
      `--figma-url must be the link of a node, with its node-id: ${figmaUrl}`,
    )
  }
  const { fileKey, nodeId } =
    /** @type {{ fileKey: string, nodeId: string }} */ (figmaNode)
  try {
    const fingerprint = await readFigmaNodeFingerprint(
      fileKey,
      nodeId,
      process.env.FIGMA_TOKEN,
    )
    return { source: { ...sourceDetails, ...fingerprint, kind: "figma" } }
  } catch (error) {
    console.error(/** @type {Error} */ (error).message)
    process.exit(3)
  }
}

/**
 * For pictures taken earlier: the commit they were taken on, with a clean tree.
 * @param {string[]} sourcePaths from the repo's root
 * @returns {Pick<import("./lib/captureFile.mjs").Capture, "git" | "source">}
 */
function readEarlierCodeSource(sourcePaths) {
  const commit = resolveCommit(
    repositoryRoot,
    /** @type {string} */ (givenCommit),
  )
  if (!commit) {
    exitOnWrongArguments(
      `--commit names no commit of this repo: ${givenCommit}`,
    )
  }
  const pathsMissingThen = listPathsMissingAtCommit(
    repositoryRoot,
    /** @type {string} */ (commit),
    sourcePaths,
  )
  if (pathsMissingThen.length) {
    exitOnWrongArguments(
      `Source path not in the repo at that commit: ${pathsMissingThen.join(", ")}`,
    )
  }
  return {
    git: {
      commit: /** @type {string} */ (commit),
      branch: readSingleValue(valuesByOption, "--branch") ?? null,
      dirty: false,
      dirty_files: [],
      source_paths: sourcePaths,
    },
    source: { ...sourceDetails, kind: /** @type {string} */ (sourceKind) },
  }
}

/**
 * The source paths the pictures are drawn from, and what git says about them now.
 * @returns {Pick<import("./lib/captureFile.mjs").Capture, "git" | "source">}
 */
function readCodeSource() {
  if (valuesByOption.has("--figma-url")) {
    exitOnWrongArguments("--figma-url goes with --source-kind figma only.")
  }
  const givenSourcePaths = (valuesByOption.get("--source-path") ?? []).map(
    ([sourcePath]) => toRepositoryPath(repositoryRoot, sourcePath),
  )
  const sourcePaths = givenSourcePaths.length
    ? givenSourcePaths
    : (subjectDefaults?.source_paths ?? [])
  if (sourcePaths.length === 0) {
    exitOnWrongArguments(
      "--source-path is required the first time a subject is captured.",
    )
  }
  const sourcePathsOutsideRepo = sourcePaths.filter(
    (sourcePath) => sourcePath === "" || isOutsideRepository(sourcePath),
  )
  if (sourcePathsOutsideRepo.length) {
    exitOnWrongArguments(
      `A source path must be a file or folder inside the repo, not the repo itself: ${sourcePathsOutsideRepo.join(", ")}`,
    )
  }
  if (isImportOfEarlierPictures) {
    return readEarlierCodeSource(sourcePaths)
  }
  const missingSourcePaths = sourcePaths.filter(
    (sourcePath) => !fs.existsSync(path.join(repositoryRoot, sourcePath)),
  )
  if (missingSourcePaths.length) {
    exitOnWrongArguments(
      `Source path not found: ${missingSourcePaths.join(", ")}`,
    )
  }
  try {
    return {
      git: {
        ...readGitFacts(repositoryRoot, sourcePaths),
        source_paths: sourcePaths,
      },
      source: { ...sourceDetails, kind: /** @type {string} */ (sourceKind) },
    }
  } catch {
    console.error(
      "git can't name the current commit: a capture is filed with its commit, so the repo needs at least one.",
    )
    process.exit(2)
  }
}

const takenAt = formatLocalTimeWithOffset(takenAtDate)
/** @type {import("./lib/captureFile.mjs").Capture} */
const capture = {
  schema_version: SCHEMA_VERSION,
  taken_at: takenAt,
  about: /** @type {string} */ (about),
  ...sourceOfPictures,
  ...(applicationData && { application_data: applicationData }),
  ...(viewport && { viewport }),
  ...(valuesByOption.has("--taken-by") && {
    taken_by: readSingleValue(valuesByOption, "--taken-by"),
  }),
  ...(isImportOfEarlierPictures && {
    imported_at: formatLocalTimeWithOffset(new Date()),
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
writeSubjectDefaults(subjectFolder, nextSubjectDefaults)

if (!isCatalogIgnoredByGit(repositoryRoot, catalogRoot)) {
  console.warn(
    `Warning: git does not ignore ${path.relative(repositoryRoot, catalogRoot)}. Screenshots show real data: add it to .gitignore unless committing them is intended.`,
  )
}
if (capture.git?.dirty) {
  console.log(
    `${capture.git.dirty_files.length} uncommitted file(s) under the source paths are recorded with the capture.`,
  )
}
console.log("Save the PNGs in this folder, then run finish.mjs on it:")
console.log(setFolder)
