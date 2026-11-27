// @ts-check
// The settings a repo gives the skill, in `.claude/github-pr-media-uploads.json` at the root of the
// repo the scripts run from, or under the plugin's former name, `.claude/github-pr-screenshots.json`.
// The file is optional:
// - screenshotsPlaceholder: the exact text the repo's pull request template leaves where
//   screenshots go, line breaks included. The screenshots replace it. Without it, only a
//   `<!-- screenshots -->` line marks the place.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

export const REPOSITORY_SETTINGS_FILE = path.join(
  ".claude",
  "github-pr-media-uploads.json",
)
const FORMER_REPOSITORY_SETTINGS_FILE = path.join(
  ".claude",
  "github-pr-screenshots.json",
)

/**
 * @param {string} repositoryRoot
 * @returns {string | null} the settings file under the current name, else under the former one,
 *   else null
 */
export function findRepositorySettingsFile(repositoryRoot) {
  return (
    [REPOSITORY_SETTINGS_FILE, FORMER_REPOSITORY_SETTINGS_FILE]
      .map((settingsFile) => path.join(repositoryRoot, settingsFile))
      .find((settingsFile) => fs.existsSync(settingsFile)) ?? null
  )
}

/** @returns {string | null} the placeholder the settings name, or null without settings or placeholder */
export function readConfiguredScreenshotsPlaceholder() {
  let repositoryRoot
  try {
    repositoryRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf8",
    }).trim()
  } catch {
    return null
  }
  const settingsFile = findRepositorySettingsFile(repositoryRoot)
  if (!settingsFile) return null

  const { screenshotsPlaceholder } = JSON.parse(
    fs.readFileSync(settingsFile, "utf8"),
  )
  if (
    screenshotsPlaceholder !== undefined &&
    (typeof screenshotsPlaceholder !== "string" || !screenshotsPlaceholder)
  ) {
    throw new Error(
      `${settingsFile}: screenshotsPlaceholder must be a non-empty string.`,
    )
  }
  return screenshotsPlaceholder ?? null
}
