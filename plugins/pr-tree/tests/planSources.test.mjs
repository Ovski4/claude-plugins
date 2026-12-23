// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import {
  copySpecsSources,
  listSpecsFilesProblems,
  parseSpecsFile,
  readSpecsSources,
} from "../scripts/lib/planSources.mjs"
import {
  APPROVED_SPECS_TEXT,
  DRAFT_SPECS_TEXT,
} from "./support/specsFixtures.mjs"

/**
 * @param {import("node:test").TestContext} testContext
 * @returns {string} a folder removed when the test ends
 */
function createTemporaryFolder(testContext) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-sources-"))
  testContext.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  return folder
}

/**
 * @param {string} folder
 * @param {string} file from the folder
 * @param {string} text
 * @returns {string} the absolute path of the file written
 */
function writeFile(folder, file, text) {
  const absolutePath = path.join(folder, file)
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true })
  fs.writeFileSync(absolutePath, text)
  return absolutePath
}

test("a specs file gives the day it was approved and its components with their verdict", () => {
  assert.deepEqual(parseSpecsFile(APPROVED_SPECS_TEXT), {
    approvedOn: "2026-11-26",
    components: [
      { name: "DayTimeline", verdict: "To create" },
      { name: "WeekGrid", verdict: "To adapt" },
      { name: "Shared rules", verdict: null },
    ],
  })
  assert.deepEqual(parseSpecsFile(DRAFT_SPECS_TEXT), {
    approvedOn: null,
    components: [{ name: "DayTimeline", verdict: "To create" }],
  })
})

test("only approved specs files that exist, of folders with different names, can be sources", (testContext) => {
  const folder = createTemporaryFolder(testContext)
  const approved = writeFile(
    folder,
    "editor-modes/specs.md",
    APPROVED_SPECS_TEXT,
  )
  const draft = writeFile(folder, "week-view/specs.md", DRAFT_SPECS_TEXT)
  const sameName = writeFile(
    folder,
    "other/editor-modes/specs.md",
    APPROVED_SPECS_TEXT,
  )
  const missing = path.join(folder, "nowhere/specs.md")
  assert.deepEqual(listSpecsFilesProblems([approved]), [])
  assert.deepEqual(
    listSpecsFilesProblems([approved, draft, missing, sameName]),
    [
      `${draft} is a draft: it has no line "Approved by the developer on <date>"`,
      `${missing} does not exist`,
      `${sameName} would be copied as editor-modes.md, like another specs file: give files of folders with different names`,
    ],
  )
})

test("the specs files are copied into the plan folder, and a new set replaces the earlier one", (testContext) => {
  const folder = createTemporaryFolder(testContext)
  const planFolder = path.join(folder, "plan")
  assert.deepEqual(readSpecsSources(planFolder), [])

  const editorModes = writeFile(
    folder,
    "editor-modes/specs.md",
    APPROVED_SPECS_TEXT,
  )
  const weekView = writeFile(
    folder,
    "week-view/specs.md",
    "Approved by the developer on 2026-11-27.\n",
  )
  copySpecsSources(planFolder, [weekView, editorModes])
  assert.deepEqual(readSpecsSources(planFolder), [
    {
      file: "sources/specs/editor-modes.md",
      approvedOn: "2026-11-26",
      sha256:
        "d5a5cfce4015158e3b7ec36faf1d87fbe57994415096c7c9c5e1e15b67364198",
      components: [
        { name: "DayTimeline", verdict: "To create" },
        { name: "WeekGrid", verdict: "To adapt" },
        { name: "Shared rules", verdict: null },
      ],
    },
    {
      file: "sources/specs/week-view.md",
      approvedOn: "2026-11-27",
      sha256:
        "2d908d7c418614f97d6d076068cd2eb1ede3460ee90760f2ef4b57b26e0820a7",
      components: [],
    },
  ])

  copySpecsSources(planFolder, [weekView])
  assert.deepEqual(
    readSpecsSources(planFolder).map((source) => source.file),
    ["sources/specs/week-view.md"],
  )

  // A source given again from the plan folder itself is still there afterwards.
  const sourcesFolder = path.join(planFolder, "sources/specs")
  const copyInPlanFolder = writeFile(
    sourcesFolder,
    "editor-modes/specs.md",
    APPROVED_SPECS_TEXT,
  )
  copySpecsSources(planFolder, [copyInPlanFolder])
  // What the folder holds beside the copies is no source: a file of the system, a
  // folder, a text without its approval.
  writeFile(sourcesFolder, ".DS_Store", "")
  writeFile(sourcesFolder, "notes/draft.md", DRAFT_SPECS_TEXT)
  writeFile(sourcesFolder, "draft.md", DRAFT_SPECS_TEXT)
  assert.deepEqual(
    readSpecsSources(planFolder).map((source) => source.file),
    ["sources/specs/editor-modes.md"],
  )
})
