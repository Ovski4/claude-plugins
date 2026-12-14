import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import {
  commitEverything,
  makeRepository,
  runGit,
  runScript,
  writePng,
  writeRepositoryFile,
} from "./support.mjs"

/**
 * A repo whose first commit has `src/screen/Screen.tsx`, and whose second commit changes it and
 * deletes `src/old/Old.tsx`: pictures taken on the first commit are filed after the second.
 */
function makeRepositoryThatMovedOn() {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/old/Old.tsx", "old v1\n")
  const firstCommit = commitEverything(repositoryRoot, "with the old screen")
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  fs.rmSync(path.join(repositoryRoot, "src/old"), { recursive: true })
  commitEverything(repositoryRoot, "moved on")
  return { repositoryRoot, firstCommit }
}

/** @param {string} commit */
const startOfEarlierPictures = (commit) => [
  "old-screen",
  "before-move",
  "--about",
  "The old screen before the move",
  "--source-kind",
  "app",
  "--source-path",
  "src/old",
  "--taken-at",
  "2026-11-25T11:46:35Z",
  "--commit",
  commit.slice(0, 9),
  "--branch",
  "feature-move",
]

/** @param {string} setFolder */
function readCaptureOf(setFolder) {
  return JSON.parse(
    fs.readFileSync(path.join(setFolder, "capture.json"), "utf8"),
  )
}

test("start files earlier pictures with the time and commit they were taken on, and a clean tree", () => {
  const { repositoryRoot, firstCommit } = makeRepositoryThatMovedOn()
  const result = runScript(
    "start",
    repositoryRoot,
    startOfEarlierPictures(firstCommit),
  )
  assert.equal(result.exitCode, 0, result.errors)
  const setFolder = /** @type {string} */ (
    result.output.trim().split("\n").at(-1)
  )
  const capture = readCaptureOf(setFolder)
  assert.equal(Date.parse(capture.taken_at), Date.parse("2026-11-25T11:46:35Z"))
  assert.match(path.basename(setFolder), /^2026-11-25-before-move$/)
  assert.deepEqual(capture.git, {
    commit: firstCommit,
    branch: "feature-move",
    dirty: false,
    dirty_files: [],
    source_paths: ["src/old"],
  })
  assert.ok(Date.parse(capture.imported_at) > Date.parse(capture.taken_at))
})

test("finish closes a set of earlier pictures although the code moved on, and find says so", () => {
  const { repositoryRoot, firstCommit } = makeRepositoryThatMovedOn()
  const started = runScript(
    "start",
    repositoryRoot,
    startOfEarlierPictures(firstCommit),
  )
  const setFolder = /** @type {string} */ (
    started.output.trim().split("\n").at(-1)
  )
  writePng(path.join(setFolder, "1-old.png"), 800, 600)
  const finished = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(finished.exitCode, 0, finished.errors)

  const found = JSON.parse(runScript("find", repositoryRoot, ["--json"]).output)
  assert.equal(found.capture_sets[0].verdict, "code changed")
  assert.deepEqual(found.capture_sets[0].changed_files, ["src/old/Old.tsx"])
})

test("earlier pictures of code that has not moved since read code unchanged", () => {
  const { repositoryRoot } = makeRepositoryThatMovedOn()
  const secondCommit = runGit(repositoryRoot, ["rev-parse", "HEAD"])
  const started = runScript("start", repositoryRoot, [
    ...startOfEarlierPictures(secondCommit).slice(0, 6),
    "--source-path",
    "src/screen",
    "--taken-at",
    "2026-11-25T11:46:35Z",
    "--commit",
    secondCommit,
  ])
  const setFolder = /** @type {string} */ (
    started.output.trim().split("\n").at(-1)
  )
  writePng(path.join(setFolder, "1-screen.png"), 800, 600)
  runScript("finish", repositoryRoot, [setFolder])
  const found = JSON.parse(runScript("find", repositoryRoot, ["--json"]).output)
  assert.equal(found.capture_sets[0].verdict, "code unchanged")
})

for (const [caseName, changeArguments, expectedError] of [
  [
    "a commit the repo doesn't have",
    (/** @type {string[]} */ startArguments) =>
      startArguments.map((argument) =>
        argument.length === 9 && /^[0-9a-f]+$/.test(argument)
          ? "0123456789"
          : argument,
      ),
    /--commit names no commit of this repo/,
  ],
  [
    "a source path that was not in the repo at that commit",
    (/** @type {string[]} */ startArguments) =>
      startArguments.map((argument) =>
        argument === "src/old" ? "src/screen/Missing.tsx" : argument,
      ),
    /Source path not in the repo at that commit: src\/screen\/Missing\.tsx/,
  ],
  [
    "--taken-at without --commit",
    (/** @type {string[]} */ startArguments) => startArguments.slice(0, 10),
    /--taken-at and --commit go together/,
  ],
  [
    "a time without its offset",
    (/** @type {string[]} */ startArguments) =>
      startArguments.map((argument) =>
        argument === "2026-11-25T11:46:35Z" ? "2026-11-25T11:46:35" : argument,
      ),
    /--taken-at must be a past time with its offset/,
  ],
  [
    "a time in the future",
    (/** @type {string[]} */ startArguments) =>
      startArguments.map((argument) =>
        argument === "2026-11-25T11:46:35Z" ? "2999-01-01T00:00:00Z" : argument,
      ),
    /--taken-at must be a past time/,
  ],
  [
    "--branch alone",
    () => [
      "old-screen",
      "x",
      "--about",
      "x",
      "--source-kind",
      "app",
      "--source-path",
      "src/screen",
      "--branch",
      "main",
    ],
    /--branch goes with --taken-at and --commit only/,
  ],
  [
    "a Figma export",
    (/** @type {string[]} */ startArguments) =>
      startArguments.map((argument) =>
        argument === "app" ? "figma" : argument,
      ),
    /file earlier pictures of code, not Figma exports/,
  ],
]) {
  test(`start refuses to file earlier pictures with ${caseName}`, () => {
    const { repositoryRoot, firstCommit } = makeRepositoryThatMovedOn()
    const result = runScript(
      "start",
      repositoryRoot,
      /** @type {Function} */ (changeArguments)(
        startOfEarlierPictures(firstCommit),
      ),
    )
    assert.equal(result.exitCode, 1)
    assert.match(result.errors, /** @type {RegExp} */ (expectedError))
  })
}
