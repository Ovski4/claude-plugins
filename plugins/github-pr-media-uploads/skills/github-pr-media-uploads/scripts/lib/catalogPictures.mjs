// @ts-check
// Pictures filed by the screenshot-catalog plugin: each one sits in a folder whose capture.json
// records the commit or the Figma node it was drawn from. Such a picture may show code that has
// changed since; this plugin can't judge that by itself, so prepare.mjs asks for the check first.
// Repos that don't use screenshot-catalog have no capture.json, and nothing here applies to them.
import fs from "node:fs"
import path from "node:path"

const CATALOG_CAPTURE_FILE_NAME = "capture.json"

/**
 * @param {string[]} files absolute paths
 * @returns {string[]} those that sit next to a screenshot-catalog capture.json
 */
export function listFilesFiledInScreenshotCatalog(files) {
  return files.filter((file) =>
    fs.existsSync(path.join(path.dirname(file), CATALOG_CAPTURE_FILE_NAME)),
  )
}
