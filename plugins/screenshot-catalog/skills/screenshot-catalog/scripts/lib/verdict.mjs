// @ts-check
// Whether the code a capture was drawn from changed since its pictures were taken, and how to
// say it. Only code is compared: the data an application showed (a local database, a seed) can't
// be checked, so the sentence about an app's capture says so.
import {
  hashFileInWorkingTree,
  isCommitKnown,
  listFilesDifferingFromCommit,
} from "./gitFacts.mjs"

/**
 * @typedef {{
 *   verdict: "code unchanged" | "code changed" | "can't tell",
 *   changedFiles: string[],
 *   reason?: string,
 * }} CaptureVerdict
 *   `changedFiles`: from the repo's root, for "code changed". `reason`: for "can't tell".
 */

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
  } = capture.git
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
