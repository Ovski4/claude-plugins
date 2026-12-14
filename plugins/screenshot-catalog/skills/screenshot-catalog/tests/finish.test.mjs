import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import {
  commitEverything,
  makeRepository,
  runScript,
  startCaptureOfScreen,
  writePng,
  writeRepositoryFile,
} from "./support.mjs"

/** @param {string} setFolder */
function readCaptureOf(setFolder) {
  return JSON.parse(
    fs.readFileSync(path.join(setFolder, "capture.json"), "utf8"),
  )
}

test("finish lists the folder's PNG images with their size, in name order", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "2-detail.png"), 318, 3004)
  writePng(path.join(setFolder, "1-list.png"), 1440, 900)
  const result = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(result.exitCode, 0, result.errors)
  assert.deepEqual(readCaptureOf(setFolder).files, [
    { name: "1-list.png", width: 1440, height: 900 },
    { name: "2-detail.png", width: 318, height: 3004 },
  ])
  assert.match(result.output, /Filed screen \/ .*first-look: 2 image\(s\)/)
})

test("finish keeps what start recorded", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  const captureAtStart = readCaptureOf(setFolder)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  runScript("finish", repositoryRoot, [setFolder])
  const { files, ...captureWithoutImages } = readCaptureOf(setFolder)
  assert.deepEqual(captureWithoutImages, captureAtStart)
})

test("finish records what one image shows when told", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  runScript("finish", repositoryRoot, [
    setFolder,
    "--file-about",
    "1-list.png",
    "The list, empty",
  ])
  assert.deepEqual(readCaptureOf(setFolder).files, [
    { name: "1-list.png", width: 800, height: 600, about: "The list, empty" },
  ])
})

test("finish leaves out a .png file that is not a PNG image, with a warning", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  fs.writeFileSync(path.join(setFolder, "2-broken.png"), "not an image")
  const result = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(result.exitCode, 0)
  assert.match(result.errors, /2-broken\.png is not a PNG image/)
  assert.equal(readCaptureOf(setFolder).files.length, 1)
})

test("finish refuses a folder without any image, and leaves capture.json as it was", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  const result = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /files must list at least one PNG image/)
  assert.equal(readCaptureOf(setFolder).files, undefined)
})

test("finish refuses a description for an image that is not in the folder", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  const result = runScript("finish", repositoryRoot, [
    setFolder,
    "--file-about",
    "9-missing.png",
    "Nothing",
  ])
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /9-missing\.png/)
})

test("finish refuses a folder start did not open", () => {
  const repositoryRoot = makeRepository()
  const result = runScript("finish", repositoryRoot, [repositoryRoot])
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /open the capture set with start\.mjs first/)
})

test("finish names every broken rule of a capture.json edited by hand", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  const capture = readCaptureOf(setFolder)
  capture.about = ""
  capture.source.kind = "figma"
  capture.git.source_paths = []
  fs.writeFileSync(
    path.join(setFolder, "capture.json"),
    JSON.stringify(capture),
  )
  const result = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(result.exitCode, 1)
  assert.match(result.errors, /about must say/)
  assert.match(result.errors, /source\.kind must be one of/)
  assert.match(result.errors, /git\.source_paths must name at least one/)
})

test("finish refuses a set whose source file was edited since start, and names the file", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")

  const result = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(result.exitCode, 1)
  assert.match(
    result.errors,
    /source files are not as start\.mjs recorded them/,
  )
  assert.match(result.errors, /\n {2}src\/screen\/Screen\.tsx\n/)
  const capture = JSON.parse(
    fs.readFileSync(path.join(setFolder, "capture.json"), "utf8"),
  )
  assert.equal(capture.files, undefined)
})

test("finish refuses a set when a file that was uncommitted at start was edited again", () => {
  const repositoryRoot = makeRepository()
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v2\n")
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v3\n")

  assert.equal(runScript("finish", repositoryRoot, [setFolder]).exitCode, 1)
})

test("finish closes a set when only files outside its source paths moved since start", () => {
  const repositoryRoot = makeRepository()
  const setFolder = startCaptureOfScreen(repositoryRoot)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  writeRepositoryFile(repositoryRoot, "src/other/Other.tsx", "other v2\n")
  commitEverything(repositoryRoot, "second")

  const result = runScript("finish", repositoryRoot, [setFolder])
  assert.equal(result.exitCode, 0, result.errors)
})
