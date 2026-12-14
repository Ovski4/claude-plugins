import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

import {
  commitEverything,
  makeRepository,
  runGit,
  runScript,
  startCaptureOfScreen,
  writeRepositoryFile,
} from "./support.mjs"

/** @param {string} setFolder */
function readCaptureOf(setFolder) {
  return JSON.parse(
    fs.readFileSync(path.join(setFolder, "capture.json"), "utf8"),
  )
}

test("start files the set under <catalog root>/<subject>/<date>-<label>", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  assert.equal(
    path.dirname(setFolder),
    path.join(repositoryRoot, ".claude", "local", "screenshots", "screen"),
  )
  assert.match(path.basename(setFolder), /^\d{4}-\d{2}-\d{2}-first-look$/)
})

test("start records the commit, the branch and a clean tree", () => {
  const repositoryRoot = makeRepository()
  const capture = readCaptureOf(startCaptureOfScreen(repositoryRoot))
  assert.equal(
    capture.git.commit,
    runGit(repositoryRoot, ["rev-parse", "HEAD"]),
  )
  assert.equal(capture.git.branch, "main")
  assert.equal(capture.git.dirty, false)
  assert.deepEqual(capture.git.dirty_files, [])
  assert.deepEqual(capture.git.source_paths, ["src/screen"])
  assert.equal(capture.source.kind, "storybook")
  assert.equal(capture.files, undefined)
})

test("start records the uncommitted files under the source paths, and only those", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  writeRepositoryFile(repositoryRoot, "src/screen/New.tsx", "new\n")
  writeRepositoryFile(repositoryRoot, "src/other/Other.tsx", "other v2\n")
  const capture = readCaptureOf(startCaptureOfScreen(repositoryRoot))
  assert.equal(capture.git.dirty, true)
  assert.deepEqual(
    capture.git.dirty_files.map(
      (/** @type {{ path: string }} */ dirtyFile) => dirtyFile.path,
    ),
    ["src/screen/New.tsx", "src/screen/Screen.tsx"],
  )
  assert.equal(
    capture.git.dirty_files[1].hash,
    runGit(repositoryRoot, ["hash-object", "src/screen/Screen.tsx"]),
  )
})

test("start records a deleted source file with no hash", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Row.tsx", "row\n")
  commitEverything(repositoryRoot, "row")
  fs.rmSync(path.join(repositoryRoot, "src/screen/Row.tsx"))
  const capture = readCaptureOf(startCaptureOfScreen(repositoryRoot))
  assert.deepEqual(capture.git.dirty_files, [
    { path: "src/screen/Row.tsx", hash: null },
  ])
})

test("start keeps the source details, the application data and the viewport it is given", () => {
  const repositoryRoot = makeRepository()
  const capture = readCaptureOf(
    startCaptureOfScreen(repositoryRoot, [
      "screen",
      "on-app",
      "--about",
      "The screen in the app",
      "--source-kind",
      "app",
      "--source-path",
      "src/screen",
      "--source",
      '{"url":"http://localhost:3000/screen","served_from":"main checkout"}',
      "--application-data",
      '{"organization":"acme"}',
      "--viewport",
      '{"width":1440,"height":900}',
      "--taken-by",
      "scripts/shoot.mjs",
    ]),
  )
  assert.deepEqual(capture.source, {
    url: "http://localhost:3000/screen",
    served_from: "main checkout",
    kind: "app",
  })
  assert.deepEqual(capture.application_data, { organization: "acme" })
  assert.deepEqual(capture.viewport, { width: 1440, height: 900 })
  assert.equal(capture.taken_by, "scripts/shoot.mjs")
})

test("a second capture of a subject reuses its sentence and source paths", () => {
  const repositoryRoot = makeRepository()
  startCaptureOfScreen(repositoryRoot)
  const capture = readCaptureOf(
    startCaptureOfScreen(repositoryRoot, [
      "screen",
      "second-look",
      "--source-kind",
      "storybook",
    ]),
  )
  assert.equal(capture.about, "The screen with its list")
  assert.deepEqual(capture.git.source_paths, ["src/screen"])
})

test("the same label on the same day gets a numbered folder", () => {
  const repositoryRoot = makeRepository()
  const firstFolder = startCaptureOfScreen(repositoryRoot)
  const secondFolder = startCaptureOfScreen(repositoryRoot)
  assert.equal(secondFolder, `${firstFolder}-2`)
})

test("a source path is read from the folder the script runs in", () => {
  const repositoryRoot = makeRepository()
  const result = runScript("start", path.join(repositoryRoot, "src"), [
    "screen",
    "from-src",
    "--about",
    "The screen",
    "--source-kind",
    "storybook",
    "--source-path",
    "screen",
  ])
  assert.equal(result.exitCode, 0, result.errors)
  const setFolder = /** @type {string} */ (
    result.output.trim().split("\n").at(-1)
  )
  assert.deepEqual(readCaptureOf(setFolder).git.source_paths, ["src/screen"])
})

test("the catalog root comes from the repo's settings when it names one", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(
    repositoryRoot,
    ".claude/screenshot-catalog.json",
    '{ "root": "docs/screenshots" }',
  )
  const setFolder = startCaptureOfScreen(repositoryRoot)
  assert.equal(
    path.dirname(setFolder),
    path.join(repositoryRoot, "docs", "screenshots", "screen"),
  )
})

test("start warns when git does not ignore the catalog", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(
    repositoryRoot,
    ".claude/screenshot-catalog.json",
    '{ "root": "docs/screenshots" }',
  )
  const result = runScript("start", repositoryRoot, [
    "screen",
    "first-look",
    "--about",
    "The screen",
    "--source-kind",
    "storybook",
    "--source-path",
    "src/screen",
  ])
  assert.equal(result.exitCode, 0)
  assert.match(result.errors, /git does not ignore docs\/screenshots/)
})

for (const [refusal, startArguments, message] of /** @type {const} */ ([
  [
    "a subject that is not kebab-case",
    [
      "My Screen",
      "look",
      "--about",
      "x",
      "--source-kind",
      "app",
      "--source-path",
      "src/screen",
    ],
    /kebab-case/,
  ],
  [
    "a first capture without a sentence",
    ["screen", "look", "--source-kind", "app", "--source-path", "src/screen"],
    /--about is required/,
  ],
  [
    "a first capture without a source path",
    ["screen", "look", "--about", "x", "--source-kind", "app"],
    /--source-path is required/,
  ],
  [
    "a source path that does not exist",
    [
      "screen",
      "look",
      "--about",
      "x",
      "--source-kind",
      "app",
      "--source-path",
      "src/gone",
    ],
    /Source path not found: src\/gone/,
  ],
  [
    "the whole repo as a source path",
    [
      "screen",
      "look",
      "--about",
      "x",
      "--source-kind",
      "app",
      "--source-path",
      ".",
    ],
    /inside the repo/,
  ],
  [
    "an unknown source kind",
    [
      "screen",
      "look",
      "--about",
      "x",
      "--source-kind",
      "pdf",
      "--source-path",
      "src/screen",
    ],
    /--source-kind must be one of: app, storybook, figma, other/,
  ],
  [
    "application data that is not a JSON object",
    [
      "screen",
      "look",
      "--about",
      "x",
      "--source-kind",
      "app",
      "--source-path",
      "src/screen",
      "--application-data",
      "acme",
    ],
    /--application-data must be JSON/,
  ],
])) {
  test(`start refuses ${refusal}`, () => {
    const repositoryRoot = makeRepository()
    const result = runScript("start", repositoryRoot, [...startArguments])
    assert.equal(result.exitCode, 1)
    assert.match(result.errors, message)
    assert.equal(
      fs.existsSync(
        path.join(repositoryRoot, ".claude", "local", "screenshots"),
      ),
      false,
    )
  })
}

test("start stops with exit code 2 outside a git repo", () => {
  const folderOutsideAnyRepo = fs.mkdtempSync(path.join("/tmp", "no-repo-"))
  const result = runScript("start", folderOutsideAnyRepo, ["screen", "look"])
  assert.equal(result.exitCode, 2)
})

const START_OF_SCREEN_WITHOUT_SOURCE_PATH = [
  "screen",
  "first-look",
  "--about",
  "The screen with its list",
  "--source-kind",
  "storybook",
  "--source-path",
]

/**
 * @param {string} repositoryRoot
 * @param {string} settingsContent what `.claude/screenshot-catalog.json` holds
 */
function startWithSettings(repositoryRoot, settingsContent) {
  writeRepositoryFile(
    repositoryRoot,
    ".claude/screenshot-catalog.json",
    settingsContent,
  )
  return runScript("start", repositoryRoot, [
    ...START_OF_SCREEN_WITHOUT_SOURCE_PATH,
    "src/screen",
  ])
}

for (const rootOutsideRepository of [".", "../captures", "src/../.."]) {
  test(`start refuses the catalog root ${rootOutsideRepository}, which is not a folder inside the repo`, () => {
    const repositoryRoot = makeRepository()
    const result = startWithSettings(
      repositoryRoot,
      JSON.stringify({ root: rootOutsideRepository }),
    )
    assert.equal(result.exitCode, 1)
    assert.match(result.errors, /root must be a folder inside the repo/)
    assert.equal(result.errors.trim().split("\n").length, 1)
  })
}

test("start says in one line that the settings file is not valid JSON", () => {
  const repositoryRoot = makeRepository()
  const result = startWithSettings(repositoryRoot, "{ root: ")
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /screenshot-catalog\.json is not valid JSON\.\n$/)
  assert.equal(result.errors.trim().split("\n").length, 1)
})

test("start takes a source path whose name starts with two dots", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "..generated/Screen.tsx", "generated\n")
  const result = runScript("start", repositoryRoot, [
    ...START_OF_SCREEN_WITHOUT_SOURCE_PATH,
    "..generated",
  ])
  assert.equal(result.exitCode, 0, result.errors)
})

test("start stops with exit code 2 and one line in a repo that has no commit yet", () => {
  const repositoryRoot = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "screenshot-catalog-empty-")),
  )
  runGit(repositoryRoot, ["init", "--quiet"])
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v1\n")
  const result = runScript("start", repositoryRoot, [
    ...START_OF_SCREEN_WITHOUT_SOURCE_PATH,
    "src/screen",
  ])
  assert.equal(result.exitCode, 2)
  assert.match(result.errors, /git can't name the current commit/)
  assert.equal(result.errors.trim().split("\n").length, 1)
})
