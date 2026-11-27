import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

import { findRepositorySettingsFile } from "../scripts/lib/repositorySettings.mjs"

/** @param {string[]} settingsFileNames written in the repo's .claude folder */
function makeRepositoryWith(settingsFileNames) {
  const repositoryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "settings-"))
  fs.mkdirSync(path.join(repositoryRoot, ".claude"))
  for (const name of settingsFileNames) {
    fs.writeFileSync(path.join(repositoryRoot, ".claude", name), "{}")
  }
  return repositoryRoot
}

test("the settings file under the current name wins over the former one", () => {
  const repositoryRoot = makeRepositoryWith([
    "github-pr-media-uploads.json",
    "github-pr-screenshots.json",
  ])
  assert.equal(
    findRepositorySettingsFile(repositoryRoot),
    path.join(repositoryRoot, ".claude", "github-pr-media-uploads.json"),
  )
})

test("the settings file under the plugin's former name is still read", () => {
  const repositoryRoot = makeRepositoryWith(["github-pr-screenshots.json"])
  assert.equal(
    findRepositorySettingsFile(repositoryRoot),
    path.join(repositoryRoot, ".claude", "github-pr-screenshots.json"),
  )
})

test("a repo without settings file has none", () => {
  assert.equal(findRepositorySettingsFile(makeRepositoryWith([])), null)
})
