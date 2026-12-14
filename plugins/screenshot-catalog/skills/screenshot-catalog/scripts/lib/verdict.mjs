// @ts-check
// Whether what a capture was drawn from changed since its pictures were taken, and how to say
// it: the code under its source paths, or for a Figma export the node it was exported from. The
// data an application showed (a local database, a seed) can't be checked, so the sentence about
// an app's capture says so.
import { isExportedFromFigma } from "./captureFile.mjs"
import { readFigmaNodeFingerprint } from "./figmaNode.mjs"
import {
  hashFileInWorkingTree,
  isCommitKnown,
  listFilesDifferingFromCommit,
} from "./gitFacts.mjs"

/**
 * @typedef {{
 *   verdict: "code unchanged" | "code changed" | "design unchanged" | "design changed" | "can't tell",
 *   changedFiles: string[],
 *   reason?: string,
 *   figmaFileLastModified?: string,
 * }} CaptureVerdict
 *   `changedFiles`: from the repo's root, for "code changed". `reason`: for "can't tell".
 *   `figmaFileLastModified`: when the Figma file was last saved, for "design changed".
 */

/** @param {CaptureVerdict} captureVerdict */
export function isSourceUnchanged(captureVerdict) {
  return (
    captureVerdict.verdict === "code unchanged" ||
    captureVerdict.verdict === "design unchanged"
  )
}

/**
 * @param {import("./captureFile.mjs").Capture} capture exported from Figma
 * @param {string | undefined} figmaToken
 * @returns {Promise<CaptureVerdict>}
 */
async function computeFigmaVerdict(capture, figmaToken) {
  const {
    file_key: fileKey,
    node_id: nodeId,
    node_hash: hashAtExport,
  } = /** @type {Record<string, string>} */ (capture.source)
  let fingerprintNow
  try {
    fingerprintNow = await readFigmaNodeFingerprint(fileKey, nodeId, figmaToken)
  } catch (error) {
    return {
      verdict: "can't tell",
      changedFiles: [],
      reason: /** @type {Error} */ (error).message,
    }
  }
  if (fingerprintNow.node_hash === hashAtExport) {
    return { verdict: "design unchanged", changedFiles: [] }
  }
  return {
    verdict: "design changed",
    changedFiles: [],
    figmaFileLastModified: fingerprintNow.file_last_modified,
  }
}

/**
 * @param {string} repositoryRoot
 * @param {import("./captureFile.mjs").Capture} capture
 * @param {string | undefined} figmaToken read only for a Figma export
 * @returns {Promise<CaptureVerdict>}
 */
export async function judgeCapture(repositoryRoot, capture, figmaToken) {
  return isExportedFromFigma(capture)
    ? computeFigmaVerdict(capture, figmaToken)
    : computeCaptureVerdict(repositoryRoot, capture)
}

/**
 * Compares the working tree, not only the last commit: an uncommitted change made since the
 * capture counts, and a file that was already uncommitted at the capture counts only when its
 * content is no longer the one recorded then.
 * @param {string} repositoryRoot
 * @param {import("./captureFile.mjs").Capture} capture
 * @returns {CaptureVerdict}
 */
export function computeCaptureVerdict(repositoryRoot, capture) {
  const {
    commit,
    source_paths: sourcePaths,
    dirty_files: dirtyFiles,
  } = /** @type {NonNullable<typeof capture.git>} */ (capture.git)
  if (!isCommitKnown(repositoryRoot, commit)) {
    return {
      verdict: "can't tell",
      changedFiles: [],
      reason: `commit ${commit.slice(0, 9)} is not in this repo (rebased away, or a shallow clone)`,
    }
  }
  const hashAtCaptureByFile = new Map(
    dirtyFiles.map((dirtyFile) => [dirtyFile.path, dirtyFile.hash]),
  )
  const filesToCompare = new Set([
    ...listFilesDifferingFromCommit(repositoryRoot, commit, sourcePaths),
    ...hashAtCaptureByFile.keys(),
  ])
  const changedFiles = [...filesToCompare]
    .filter((file) => {
      if (!hashAtCaptureByFile.has(file)) return true
      return (
        hashFileInWorkingTree(repositoryRoot, file) !==
        hashAtCaptureByFile.get(file)
      )
    })
    .sort()
  return {
    verdict: changedFiles.length ? "code changed" : "code unchanged",
    changedFiles,
  }
}

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * @param {string} takenAt the capture's `taken_at`
 * @param {Date} now
 * @returns {string} `today`, `1 day`, `12 days`
 */
export function describeAge(takenAt, now) {
  const days = Math.max(
    0,
    Math.floor((now.getTime() - Date.parse(takenAt)) / MILLISECONDS_PER_DAY),
  )
  if (days === 0) return "today"
  return days === 1 ? "1 day" : `${days} days`
}

/**
 * @param {Record<string, unknown> | undefined} applicationData
 * @returns {string} `organization acme, user demo`; empty without data worth naming
 */
function summarizeApplicationData(applicationData) {
  return Object.entries(applicationData ?? {})
    .filter(
      ([, value]) =>
        value !== null &&
        value !== "" &&
        !(typeof value === "object" && Object.keys(value).length === 0),
    )
    .map(
      ([key, value]) =>
        `${key} ${typeof value === "object" ? JSON.stringify(value) : String(value)}`,
    )
    .join(", ")
}

/**
 * @param {import("./captureFile.mjs").Capture} capture
 * @param {CaptureVerdict} captureVerdict
 * @param {Date} now
 * @returns {string} one sentence: the verdict and what to do with the capture
 */
export function describeCaptureVerdict(capture, captureVerdict, now) {
  const since = `since ${capture.taken_at.slice(0, 10)} (${describeAge(capture.taken_at, now)})`
  if (captureVerdict.verdict === "can't tell") {
    return `can't tell whether the code changed: ${captureVerdict.reason}. Take it again.`
  }
  if (captureVerdict.verdict === "code changed") {
    return `code changed ${since}, ${captureVerdict.changedFiles.length} file(s): take it again.`
  }
  if (captureVerdict.verdict === "design changed") {
    return `design changed in Figma ${since}, file saved ${captureVerdict.figmaFileLastModified?.slice(0, 10)}: export it again.`
  }
  if (captureVerdict.verdict === "design unchanged") {
    return `design unchanged in Figma ${since}: reusable.`
  }
  if (capture.source.kind === "storybook") {
    return `code unchanged ${since}: reusable.`
  }
  const applicationData = summarizeApplicationData(capture.application_data)
  return (
    `code unchanged ${since}; the data it shows may have changed` +
    (applicationData ? ` (application_data: ${applicationData})` : "") +
    ": reusable unless the picture is about that data."
  )
}
