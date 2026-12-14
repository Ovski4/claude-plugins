import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import {
  fileCaptureOfScreen,
  makeRepository,
  runScript,
  startCaptureOfScreen,
  writePng,
  writeRepositoryFile,
} from "./support.mjs"

const START_OF_OTHER_SCREEN = [
  "other-screen",
  "first-look",
  "--about",
  "The other screen, in the app",
  "--source-kind",
  "app",
  "--source-path",
  "src/other/Other.tsx",
  "--application-data",
  '{"organization":"acme"}',
]

/**
 * @param {string} repositoryRoot
 * @param {string[]} findArguments
 * @returns {string[]} `<subject> / <set label>` of each set found, in order
 */
function findSetNames(
  repositoryRoot,
  findArguments,
  workingFolder = repositoryRoot,
) {
  const result = runScript("find", workingFolder, [...findArguments, "--json"])
  assert.equal(result.exitCode, 0, result.errors)
  return JSON.parse(result.output).capture_sets.map(
    (/** @type {{ subject: string, set: string }} */ found) =>
      `${found.subject} / ${found.set.slice("2026-12-14-".length)}`,
  )
}

/**
 * Rewrites the time a capture set was taken at, to the first day of 2026.
 * @param {string} setFolder
 */
function backdateCapture(setFolder) {
  const captureFile = path.join(setFolder, "capture.json")
  const capture = JSON.parse(fs.readFileSync(captureFile, "utf8"))
  capture.taken_at = "2026-01-01T10:00:00+01:00"
  fs.writeFileSync(captureFile, JSON.stringify(capture))
}

/** A repo with two sets of `screen` (first-look, then second-look) and one of `other-screen`. */
function makeRepositoryWithThreeSets() {
  const repositoryRoot = makeRepository()
  backdateCapture(fileCaptureOfScreen(repositoryRoot))
  fileCaptureOfScreen(repositoryRoot, [
    "screen",
    "second-look",
    "--source-kind",
    "storybook",
  ])
  fileCaptureOfScreen(repositoryRoot, START_OF_OTHER_SCREEN)
  return repositoryRoot
}

test("find says so when the repo has no catalog yet", () => {
  const repositoryRoot = makeRepository()
  const result = runScript("find", repositoryRoot, [])
  assert.equal(result.exitCode, 0)
  assert.match(result.output, /No catalog yet/)
})

test("without a filter, find lists the latest set of each subject", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  assert.deepEqual(findSetNames(repositoryRoot, []).sort(), [
    "other-screen / first-look",
    "screen / second-look",
  ])
})

test("with a subject, find lists all its sets, newest first", () => {
  const repositoryRoot = makeRepository()
  backdateCapture(fileCaptureOfScreen(repositoryRoot))
  fileCaptureOfScreen(repositoryRoot, [
    "screen",
    "second-look",
    "--source-kind",
    "storybook",
  ])
  assert.deepEqual(findSetNames(repositoryRoot, ["screen"]), [
    "screen / second-look",
    "screen / first-look",
  ])
})

test("--path finds the sets drawn from a folder that holds the path", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  assert.deepEqual(
    findSetNames(repositoryRoot, ["--path", "src/screen/Screen.tsx"]).sort(),
    ["screen / first-look", "screen / second-look"],
  )
})

test("--path finds the sets drawn from something inside the path", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  assert.deepEqual(findSetNames(repositoryRoot, ["--path", "src/other"]), [
    "other-screen / first-look",
  ])
})

test("--path is read from the folder the script runs in", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  assert.deepEqual(
    findSetNames(
      repositoryRoot,
      ["--path", "other"],
      path.join(repositoryRoot, "src"),
    ),
    ["other-screen / first-look"],
  )
})

test("--path does not match a folder whose name only starts the same", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  writeRepositoryFile(repositoryRoot, "src/screens/List.tsx", "list\n")
  assert.deepEqual(findSetNames(repositoryRoot, ["--path", "src/screens"]), [])
})

test("--text finds the sets by a word of their sentence, case ignored", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  assert.deepEqual(findSetNames(repositoryRoot, ["--text", "IN THE APP"]), [
    "other-screen / first-look",
  ])
})

test("find prints each set with its folder, its sentence and what to do with it", () => {
  const repositoryRoot = makeRepository()
  const setFolder = fileCaptureOfScreen(repositoryRoot, START_OF_OTHER_SCREEN)
  const result = runScript("find", repositoryRoot, [])
  const lines = result.output.split("\n")
  assert.equal(lines[0], `other-screen / ${path.basename(setFolder)}`)
  assert.equal(lines[1], `  ${setFolder}`)
  assert.equal(lines[2], "  The other screen, in the app")
  assert.match(
    lines[3],
    /^  taken \d{4}-\d{2}-\d{2} \(today\) on [0-9a-f]{9} \(main\), app, 1 image\(s\): 1-list\.png$/,
  )
  assert.match(
    lines[4],
    /^  → code unchanged since .* \(application_data: organization acme\): reusable unless/,
  )
})

test("find prints the changed files under a set whose code changed", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  for (let fileNumber = 1; fileNumber <= 12; fileNumber += 1) {
    writeRepositoryFile(
      repositoryRoot,
      `src/screen/New${String(fileNumber).padStart(2, "0")}.tsx`,
      "new\n",
    )
  }
  const { output } = runScript("find", repositoryRoot, [])
  assert.match(output, /→ code changed since .*, 12 file\(s\): take it again\./)
  assert.match(output, / {6}src\/screen\/New01\.tsx\n/)
  assert.match(output, / {6}src\/screen\/New10\.tsx\n {6}and 2 more\n/)
})

test("find lists a set that was never closed and images outside any set as not filed", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  const openSetFolder = startCaptureOfScreen(repositoryRoot, [
    "screen",
    "never-closed",
    "--source-kind",
    "storybook",
  ])
  const catalogRoot = path.join(
    repositoryRoot,
    ".claude",
    "local",
    "screenshots",
  )
  writePng(path.join(catalogRoot, "loose.png"), 10, 10)
  fs.mkdirSync(path.join(catalogRoot, "screen", "by-hand"))
  writePng(path.join(catalogRoot, "screen", "by-hand", "shot.png"), 10, 10)

  const result = runScript("find", repositoryRoot, ["--json"])
  const found = JSON.parse(result.output)
  assert.equal(found.capture_sets.length, 1)
  assert.deepEqual(
    found.not_filed,
    [
      path.join(catalogRoot, "loose.png"),
      openSetFolder,
      path.join(catalogRoot, "screen", "by-hand", "shot.png"),
    ].sort(),
  )
  assert.match(
    runScript("find", repositoryRoot, []).output,
    /Not filed .*:\n {2}.*loose\.png/,
  )
})

test("find refuses an unknown option", () => {
  const repositoryRoot = makeRepository()
  const result = runScript("find", repositoryRoot, ["--since", "yesterday"])
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /Unknown option: --since/)
})

test("--path . from the repo's root finds every set", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  assert.equal(findSetNames(repositoryRoot, ["--path", "."]).length, 3)
})

test("find refuses a --path outside the repo", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  const result = runScript("find", repositoryRoot, ["--path", "../elsewhere"])
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /--path must be inside the repo: \.\.\/elsewhere/)
})

for (const [brokenContentName, brokenContent] of [
  ["that is not JSON", '{ "schema_version": 1, "about": '],
  ["without its git facts", '{ "schema_version": 1, "files": [{}] }'],
]) {
  test(`a capture.json ${brokenContentName} is listed as not filed, and the other sets are still found`, () => {
    const repositoryRoot = makeRepository()
    const brokenSetFolder = fileCaptureOfScreen(repositoryRoot)
    fs.writeFileSync(path.join(brokenSetFolder, "capture.json"), brokenContent)
    fileCaptureOfScreen(repositoryRoot, START_OF_OTHER_SCREEN)

    const result = runScript("find", repositoryRoot, ["--json"])
    assert.equal(result.exitCode, 0, result.errors)
    const found = JSON.parse(result.output)
    assert.deepEqual(
      found.capture_sets.map(
        (/** @type {{ subject: string }} */ captureSet) => captureSet.subject,
      ),
      ["other-screen"],
    )
    assert.deepEqual(found.not_filed, [brokenSetFolder])
  })
}

test("--file finds the sets holding those pictures, from any folder", () => {
  const repositoryRoot = makeRepositoryWithThreeSets()
  const found = JSON.parse(runScript("find", repositoryRoot, ["--json"]).output)
  const otherScreenSet = found.capture_sets.find(
    (/** @type {{ subject: string }} */ captureSet) =>
      captureSet.subject === "other-screen",
  )
  const picture = path.join(otherScreenSet.folder, "1-list.png")
  assert.deepEqual(
    findSetNames(
      repositoryRoot,
      ["--file", path.relative(path.join(repositoryRoot, "src"), picture)],
      path.join(repositoryRoot, "src"),
    ),
    ["other-screen / first-look"],
  )
  assert.deepEqual(
    findSetNames(repositoryRoot, [
      "--file",
      path.join(repositoryRoot, "elsewhere.png"),
    ]),
    [],
  )
})
