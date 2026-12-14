// @ts-check
// What a catalog holds: its capture sets, and the pictures that were saved in it without being
// filed (a capture set start.mjs opened and finish.mjs never closed, a set whose capture.json
// can't be read, or images outside any set).
import fs from "node:fs"
import path from "node:path"
import { listCaptureProblems, readCapture } from "./captureFile.mjs"

/**
 * @typedef {{
 *   subject: string,
 *   setName: string,
 *   folder: string,
 *   capture: import("./captureFile.mjs").Capture,
 * }} FiledCaptureSet
 *   `setName` is the set's folder name, `<date>-<label>`; `folder` is absolute.
 * @typedef {{ captureSets: FiledCaptureSet[], notFiled: string[] }} CatalogListing
 *   `captureSets` newest first. `notFiled`: absolute paths, an image outside any closed set,
 *   or the folder of a set that was never closed or whose `capture.json` can't be read.
 */

/** @param {string} folder */
function listEntries(folder) {
  return fs.readdirSync(folder, { withFileTypes: true })
}

/** @param {fs.Dirent} entry */
function isPngFile(entry) {
  return entry.isFile() && entry.name.toLowerCase().endsWith(".png")
}

/**
 * @param {string} catalogRoot absolute, existing
 * @returns {CatalogListing}
 */
export function listCatalog(catalogRoot) {
  /** @type {FiledCaptureSet[]} */
  const captureSets = []
  /** @type {string[]} */
  const notFiled = []
  const collectLooseImages = (/** @type {string} */ folder) => {
    for (const entry of listEntries(folder).filter(isPngFile)) {
      notFiled.push(path.join(folder, entry.name))
    }
  }

  collectLooseImages(catalogRoot)
  for (const subjectEntry of listEntries(catalogRoot)) {
    if (!subjectEntry.isDirectory()) continue
    const subjectFolder = path.join(catalogRoot, subjectEntry.name)
    collectLooseImages(subjectFolder)
    for (const setEntry of listEntries(subjectFolder)) {
      if (!setEntry.isDirectory()) continue
      const folder = path.join(subjectFolder, setEntry.name)
      let capture
      try {
        capture = readCapture(folder)
      } catch {
        // One capture.json that is not JSON must not hide the other sets.
        notFiled.push(folder)
        continue
      }
      if (
        capture &&
        listCaptureProblems(capture, { mustListImages: true }).length === 0
      ) {
        captureSets.push({
          subject: subjectEntry.name,
          setName: setEntry.name,
          folder,
          capture,
        })
      } else if (capture) {
        notFiled.push(folder)
      } else {
        collectLooseImages(folder)
      }
    }
  }
  // Two sets stamped the same second are ordered by folder name, so that the order is the same
  // on every run.
  captureSets.sort(
    (earlier, later) =>
      Date.parse(later.capture.taken_at) -
        Date.parse(earlier.capture.taken_at) ||
      later.setName.localeCompare(earlier.setName),
  )
  return { captureSets, notFiled: notFiled.sort() }
}

/**
 * @param {string} outerPath from the repo's root; empty for the root itself
 * @param {string} innerPath from the repo's root
 */
function containsPath(outerPath, innerPath) {
  return (
    outerPath === "" ||
    innerPath === outerPath ||
    innerPath.startsWith(`${outerPath}/`)
  )
}

/**
 * @param {FiledCaptureSet[]} captureSets newest first
 * @param {{ subject?: string, sourcePath?: string, text?: string, imageFiles?: string[] }} filters
 *   `sourcePath`, from the repo's root: keeps the sets drawn from it, from a folder holding it,
 *   or from something inside it; never a Figma set, which is drawn from no code. `text`: words found in the sentence, the subject or the set
 *   name, case ignored. `imageFiles`, absolute: keeps the sets that hold one of these pictures.
 *   Without any filter, only the latest set of each subject is kept.
 * @returns {FiledCaptureSet[]}
 */
export function filterCaptureSets(
  captureSets,
  { subject, sourcePath, text, imageFiles },
) {
  if (
    subject === undefined &&
    sourcePath === undefined &&
    text === undefined &&
    imageFiles === undefined
  ) {
    const subjectsSeen = new Set()
    return captureSets.filter((captureSet) => {
      if (subjectsSeen.has(captureSet.subject)) return false
      subjectsSeen.add(captureSet.subject)
      return true
    })
  }
  const lowerCaseText = text?.toLowerCase()
  return captureSets.filter((captureSet) => {
    if (subject !== undefined && captureSet.subject !== subject) return false
    if (
      imageFiles !== undefined &&
      !(captureSet.capture.files ?? []).some((image) =>
        imageFiles.includes(path.join(captureSet.folder, image.name)),
      )
    ) {
      return false
    }
    if (
      sourcePath !== undefined &&
      !(captureSet.capture.git?.source_paths ?? []).some(
        (capturedPath) =>
          containsPath(capturedPath, sourcePath) ||
          containsPath(sourcePath, capturedPath),
      )
    ) {
      return false
    }
    if (
      lowerCaseText !== undefined &&
      ![captureSet.capture.about, captureSet.subject, captureSet.setName].some(
        (searchedText) => searchedText.toLowerCase().includes(lowerCaseText),
      )
    ) {
      return false
    }
    return true
  })
}
