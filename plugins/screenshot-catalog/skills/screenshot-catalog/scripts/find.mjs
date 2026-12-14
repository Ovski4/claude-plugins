// @ts-check
// Usage: node scripts/find.mjs [<subject>] [--path <source path>] [--text "<words>"]
//   [--file <picture>]... [--json]
// Lists the capture sets of the repo's catalog, newest first, each with a verdict: whether the
// code it was drawn from, or the Figma node it was exported from, changed since its pictures
// were taken (rules in lib/verdict.mjs). Judging a Figma set reads Figma with FIGMA_TOKEN.
// Run from inside the repo; --path is relative to the current folder.
// - no argument: the latest set of each subject.
// - <subject>: every set of that subject.
// - --path: the sets drawn from that file or folder, from a folder holding it, or from
//   something inside it. Never a Figma set.
// - --text: the sets whose sentence, subject or name holds these words.
// - --file: the sets holding that picture (repeatable), e.g. to check pictures before putting
//   them on a pull request.
// - --json: the same as JSON: { capture_sets: [{ subject, set, folder, verdict, changed_files,
//   reason, advice, capture }], not_filed: [] }.
// Also lists what the catalog holds without being filed: a set finish.mjs never closed, a set
// whose capture.json can't be read, or images outside any set.
// Exit codes: 0 when the catalog was read, or doesn't exist yet; 1 wrong arguments or unreadable
// settings; 2 not inside a git repo.
import fs from "node:fs"
import path from "node:path"
import { isKebabCase } from "./lib/captureFile.mjs"
import { filterCaptureSets, listCatalog } from "./lib/catalogListing.mjs"
import {
  findRepositoryRoot,
  isOutsideRepository,
  readCatalogRoot,
  toRepositoryPath,
} from "./lib/catalogRoot.mjs"
import { parseCommandLine, readSingleValue } from "./lib/commandLine.mjs"
import {
  describeAge,
  describeCaptureVerdict,
  judgeCapture,
} from "./lib/verdict.mjs"

/** The changed files printed under a "code changed" set, before "and N more". */
const MAX_CHANGED_FILES_PRINTED = 10

/** @param {string} message */
function exitOnWrongArguments(message) {
  console.error(message)
  console.error(
    'Usage: node find.mjs [<subject>] [--path <source path>] [--text "<words>"] [--file <picture>]... [--json]',
  )
  process.exit(1)
}

const repositoryRoot = findRepositoryRoot(process.cwd())
if (!repositoryRoot) {
  console.error("Not inside a git repo.")
  process.exit(2)
}

let parsedCommandLine
try {
  parsedCommandLine = parseCommandLine(process.argv.slice(2), {
    "--path": 1,
    "--text": 1,
    "--file": 1,
    "--json": 0,
  })
} catch (error) {
  exitOnWrongArguments(/** @type {Error} */ (error).message)
  throw error
}
const { positionals, valuesByOption } = parsedCommandLine
const [subject] = positionals
if (
  positionals.length > 1 ||
  (subject !== undefined && !isKebabCase(subject))
) {
  exitOnWrongArguments("Give at most one subject, in kebab-case.")
}
const pathOption = readSingleValue(valuesByOption, "--path")
const sourcePath =
  pathOption === undefined
    ? undefined
    : toRepositoryPath(repositoryRoot, pathOption)
if (sourcePath !== undefined && isOutsideRepository(sourcePath)) {
  exitOnWrongArguments(`--path must be inside the repo: ${pathOption}`)
}
const imageFiles = valuesByOption.has("--file")
  ? (valuesByOption.get("--file") ?? []).map(([imageFile]) =>
      path.resolve(imageFile),
    )
  : undefined
const printsJson = valuesByOption.has("--json")

let catalogRoot
try {
  catalogRoot = readCatalogRoot(repositoryRoot)
} catch (error) {
  console.error(/** @type {Error} */ (error).message)
  process.exit(1)
}
if (!fs.existsSync(catalogRoot)) {
  if (printsJson)
    console.log(JSON.stringify({ capture_sets: [], not_filed: [] }))
  else console.log(`No catalog yet: ${catalogRoot} does not exist.`)
  process.exit(0)
}

const now = new Date()
const { captureSets, notFiled } = listCatalog(catalogRoot)
const judgedCaptureSets = []
for (const captureSet of filterCaptureSets(captureSets, {
  subject,
  sourcePath,
  text: readSingleValue(valuesByOption, "--text"),
  imageFiles,
})) {
  const captureVerdict = await judgeCapture(
    repositoryRoot,
    captureSet.capture,
    process.env.FIGMA_TOKEN,
  )
  judgedCaptureSets.push({
    ...captureSet,
    captureVerdict,
    advice: describeCaptureVerdict(captureSet.capture, captureVerdict, now),
  })
}

if (printsJson) {
  console.log(
    JSON.stringify(
      {
        capture_sets: judgedCaptureSets.map((judged) => ({
          subject: judged.subject,
          set: judged.setName,
          folder: judged.folder,
          verdict: judged.captureVerdict.verdict,
          changed_files: judged.captureVerdict.changedFiles,
          ...(judged.captureVerdict.reason && {
            reason: judged.captureVerdict.reason,
          }),
          advice: judged.advice,
          capture: judged.capture,
        })),
        not_filed: notFiled,
      },
      null,
      2,
    ),
  )
  process.exit(0)
}

if (judgedCaptureSets.length === 0) console.log("No capture set found.")
for (const {
  subject,
  setName,
  folder,
  capture,
  captureVerdict,
  advice,
} of judgedCaptureSets) {
  const images = capture.files ?? []
  const takenOn = capture.git
    ? [
        capture.git.commit.slice(0, 9),
        capture.git.branch && `(${capture.git.branch})`,
        capture.git.dirty && "with uncommitted changes",
      ]
        .filter(Boolean)
        .join(" ")
    : `Figma node ${capture.source.node_name ?? capture.source.node_id} (${capture.source.url})`
  console.log(`${subject} / ${setName}`)
  console.log(`  ${folder}`)
  console.log(`  ${capture.about}`)
  console.log(
    `  taken ${capture.taken_at.slice(0, 10)} (${describeAge(capture.taken_at, now)}) on ${takenOn}, ${capture.source.kind}, ${images.length} image(s): ${images.map((image) => image.name).join(", ")}`,
  )
  console.log(`  → ${advice}`)
  for (const changedFile of captureVerdict.changedFiles.slice(
    0,
    MAX_CHANGED_FILES_PRINTED,
  )) {
    console.log(`      ${changedFile}`)
  }
  if (captureVerdict.changedFiles.length > MAX_CHANGED_FILES_PRINTED) {
    console.log(
      `      and ${captureVerdict.changedFiles.length - MAX_CHANGED_FILES_PRINTED} more`,
    )
  }
  console.log("")
}
if (notFiled.length) {
  console.log(
    "Not filed (a set finish.mjs never closed, a set whose capture.json can't be read, or images outside any set):",
  )
  for (const notFiledPath of notFiled) console.log(`  ${notFiledPath}`)
}
