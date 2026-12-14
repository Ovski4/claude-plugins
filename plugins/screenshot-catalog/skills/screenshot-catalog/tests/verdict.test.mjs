import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import { describeAge, describeCaptureVerdict } from "../scripts/lib/verdict.mjs"
import {
  commitEverything,
  fileCaptureOfScreen,
  makeRepository,
  runScript,
  writeRepositoryFile,
} from "./support.mjs"

/**
 * @param {string} repositoryRoot
 * @returns {{ verdict: string, changed_files: string[], reason?: string, advice: string }}
 *   what find says about the only capture set of the repo
 */
function readVerdictOfOnlyCapture(repositoryRoot) {
  const result = runScript("find", repositoryRoot, ["--json"])
  assert.equal(result.exitCode, 0, result.errors)
  const { capture_sets: captureSets } = JSON.parse(result.output)
  assert.equal(captureSets.length, 1)
  return captureSets[0]
}

test("a capture whose source files did not move reads code unchanged", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  const found = readVerdictOfOnlyCapture(repositoryRoot)
  assert.equal(found.verdict, "code unchanged")
  assert.deepEqual(found.changed_files, [])
})

test("a commit that touches a source file reads code changed, and names the file", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  commitEverything(repositoryRoot, "second")
  const found = readVerdictOfOnlyCapture(repositoryRoot)
  assert.equal(found.verdict, "code changed")
  assert.deepEqual(found.changed_files, ["src/screen/Screen.tsx"])
})

test("an uncommitted change to a source file reads code changed", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  assert.equal(readVerdictOfOnlyCapture(repositoryRoot).verdict, "code changed")
})

test("a new file under a source path reads code changed", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  writeRepositoryFile(repositoryRoot, "src/screen/Row.tsx", "row\n")
  const found = readVerdictOfOnlyCapture(repositoryRoot)
  assert.equal(found.verdict, "code changed")
  assert.deepEqual(found.changed_files, ["src/screen/Row.tsx"])
})

test("a change outside the source paths leaves code unchanged", () => {
  const repositoryRoot = makeRepository()
  fileCaptureOfScreen(repositoryRoot)
  writeRepositoryFile(repositoryRoot, "src/other/Other.tsx", "other v2\n")
  commitEverything(repositoryRoot, "second")
  writeRepositoryFile(repositoryRoot, "src/other/New.tsx", "new\n")
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )
})

test("a file already uncommitted at the capture, untouched since, leaves code unchanged", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  fileCaptureOfScreen(repositoryRoot)
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )
})

test("committing as it was a file uncommitted at the capture leaves code unchanged", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  fileCaptureOfScreen(repositoryRoot)
  commitEverything(repositoryRoot, "second")
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )
})

test("a file uncommitted at the capture and edited again reads code changed", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  fileCaptureOfScreen(repositoryRoot)
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v3\n")
  const found = readVerdictOfOnlyCapture(repositoryRoot)
  assert.equal(found.verdict, "code changed")
  assert.deepEqual(found.changed_files, ["src/screen/Screen.tsx"])
})

test("undoing a change that was uncommitted at the capture reads code changed", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  fileCaptureOfScreen(repositoryRoot)
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v1\n")
  assert.equal(readVerdictOfOnlyCapture(repositoryRoot).verdict, "code changed")
})

test("a file deleted at the capture reads code changed once it is back", () => {
  const repositoryRoot = makeRepository()
  fs.rmSync(path.join(repositoryRoot, "src/screen/Screen.tsx"))
  writeRepositoryFile(repositoryRoot, "src/screen/Kept.tsx", "kept\n")
  fileCaptureOfScreen(repositoryRoot)
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v1\n")
  assert.equal(readVerdictOfOnlyCapture(repositoryRoot).verdict, "code changed")
})

test("a capture whose commit is not in the repo reads can't tell", () => {
  const repositoryRoot = makeRepository()
  const captureFile = path.join(
    fileCaptureOfScreen(repositoryRoot),
    "capture.json",
  )
  const capture = JSON.parse(fs.readFileSync(captureFile, "utf8"))
  capture.git.commit = "0123456789abcdef0123456789abcdef01234567"
  fs.writeFileSync(captureFile, JSON.stringify(capture))
  const found = readVerdictOfOnlyCapture(repositoryRoot)
  assert.equal(found.verdict, "can't tell")
  assert.match(found.reason ?? "", /commit 012345678 is not in this repo/)
  assert.match(found.advice, /Take it again/)
})

test("a source file with an accent in its name is compared like any other", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/café.tsx", "café v1\n")
  fileCaptureOfScreen(repositoryRoot)
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )
  commitEverything(repositoryRoot, "second")
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )

  writeRepositoryFile(repositoryRoot, "src/screen/café.tsx", "café v2\n")
  const found = readVerdictOfOnlyCapture(repositoryRoot)
  assert.equal(found.verdict, "code changed")
  assert.deepEqual(found.changed_files, ["src/screen/café.tsx"])
})

test("a source path with brackets in its name means that file, not a pattern", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/pages/[id].tsx", "page v1\n")
  writeRepositoryFile(repositoryRoot, "src/pages/i.tsx", "other page v1\n")
  commitEverything(repositoryRoot, "second")
  fileCaptureOfScreen(repositoryRoot, [
    "page",
    "first-look",
    "--about",
    "The page of one item",
    "--source-kind",
    "storybook",
    "--source-path",
    "src/pages/[id].tsx",
  ])
  writeRepositoryFile(repositoryRoot, "src/pages/i.tsx", "other page v2\n")
  assert.equal(
    readVerdictOfOnlyCapture(repositoryRoot).verdict,
    "code unchanged",
  )
  writeRepositoryFile(repositoryRoot, "src/pages/[id].tsx", "page v2\n")
  assert.deepEqual(readVerdictOfOnlyCapture(repositoryRoot).changed_files, [
    "src/pages/[id].tsx",
  ])
})

const CAPTURE_OF_14_DECEMBER = {
  schema_version: 1,
  taken_at: "2026-12-14T10:18:00+01:00",
  about: "The screen",
  git: {
    commit: "abc",
    branch: "main",
    dirty: false,
    dirty_files: [],
    source_paths: ["src"],
  },
  source: { kind: "storybook" },
}
const THREE_DAYS_LATER = new Date("2026-12-17T12:00:00+01:00")

test("the age of a capture is counted in whole days", () => {
  assert.equal(
    describeAge(
      "2026-12-14T10:18:00+01:00",
      new Date("2026-12-14T23:00:00+01:00"),
    ),
    "today",
  )
  assert.equal(
    describeAge(
      "2026-12-14T10:18:00+01:00",
      new Date("2026-12-15T10:18:00+01:00"),
    ),
    "1 day",
  )
  assert.equal(
    describeAge("2026-12-14T10:18:00+01:00", THREE_DAYS_LATER),
    "3 days",
  )
})

test("an unchanged Storybook capture is said reusable", () => {
  assert.equal(
    describeCaptureVerdict(
      CAPTURE_OF_14_DECEMBER,
      { verdict: "code unchanged", changedFiles: [] },
      THREE_DAYS_LATER,
    ),
    "code unchanged since 2026-12-14 (3 days): reusable.",
  )
})

test("an unchanged app capture warns that its data may have changed, and names that data", () => {
  assert.equal(
    describeCaptureVerdict(
      {
        ...CAPTURE_OF_14_DECEMBER,
        source: { kind: "app" },
        application_data: {
          organization: "acme",
          user: "demo",
          forced_flags: {},
        },
      },
      { verdict: "code unchanged", changedFiles: [] },
      THREE_DAYS_LATER,
    ),
    "code unchanged since 2026-12-14 (3 days); the data it shows may have changed (application_data: organization acme, user demo): reusable unless the picture is about that data.",
  )
})

test("a changed capture is said to be taken again, with its number of changed files", () => {
  assert.equal(
    describeCaptureVerdict(
      CAPTURE_OF_14_DECEMBER,
      { verdict: "code changed", changedFiles: ["src/a.tsx", "src/b.tsx"] },
      THREE_DAYS_LATER,
    ),
    "code changed since 2026-12-14 (3 days), 2 file(s): take it again.",
  )
})
