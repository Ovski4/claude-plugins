import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

import { listFilesFiledInScreenshotCatalog } from "../scripts/lib/catalogPictures.mjs"

test("only pictures sitting next to a screenshot-catalog capture.json are listed", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-pictures-"))
  const setFolder = path.join(folder, "screen", "2026-12-14-first-look")
  fs.mkdirSync(setFolder, { recursive: true })
  fs.writeFileSync(path.join(setFolder, "capture.json"), "{}")
  const filedPicture = path.join(setFolder, "1-list.png")
  const loosePicture = path.join(folder, "loose.png")
  assert.deepEqual(
    listFilesFiledInScreenshotCatalog([loosePicture, filedPicture]),
    [filedPicture],
  )
})
