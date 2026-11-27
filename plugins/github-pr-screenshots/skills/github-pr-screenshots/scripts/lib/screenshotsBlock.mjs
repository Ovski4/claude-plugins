// @ts-check
// The screenshots block and where it goes. The rules are fixed so that the result doesn't depend
// on the model running the skill.
// In a pull request description, the first of these found is replaced:
// 1. a block between SCREENSHOTS_START and SCREENSHOTS_END, left by an earlier run;
// 2. the placeholder the repo's settings name (lib/repositorySettings.mjs);
// 3. a SCREENSHOTS_START line alone;
// else a "## Screenshots" section is added at the end.
// In a review comment, the block of an earlier run is replaced, else the block is added at the end.

export const SCREENSHOTS_START = "<!-- screenshots -->"
export const SCREENSHOTS_END = "<!-- /screenshots -->"

const IMAGE_FILE_EXTENSIONS = [".png"]
// GitHub plays these in the page; it does so only for a link alone on its line, not inside ![]().
const VIDEO_FILE_EXTENSIONS = [".mp4", ".mov", ".webm"]
export const ACCEPTED_FILE_EXTENSIONS = [
  ...IMAGE_FILE_EXTENSIONS,
  ...VIDEO_FILE_EXTENSIONS,
]

const MEGABYTE = 1024 * 1024
// GitHub's limits: 10 MB for an image, and for a video on a free plan; 100 MB for a video on a
// paid plan. The plan can't be read from the page, so a video in between only gets a warning.
const IMAGE_SIZE_LIMIT = 10 * MEGABYTE
const FREE_PLAN_VIDEO_SIZE_LIMIT = 10 * MEGABYTE
const PAID_PLAN_VIDEO_SIZE_LIMIT = 100 * MEGABYTE

/**
 * @param {string} filePath
 * @returns {"image" | "video" | null} null for a file type the skill doesn't upload
 */
export function readFileKind(filePath) {
  const lowerCasePath = filePath.toLowerCase()
  const hasExtension = (/** @type {string} */ extension) =>
    lowerCasePath.endsWith(extension)
  if (IMAGE_FILE_EXTENSIONS.some(hasExtension)) return "image"
  if (VIDEO_FILE_EXTENSIONS.some(hasExtension)) return "video"
  return null
}

/**
 * Checked before uploading: GitHub's page shows a refused file in a way the uploader can't read,
 * so a refused file would otherwise look like a slow upload.
 * @param {"image" | "video"} fileKind
 * @param {number} sizeInBytes
 * @returns {"accepted" | "too big" | "too big on a free plan"}
 */
export function checkFileSize(fileKind, sizeInBytes) {
  if (fileKind === "image") {
    return sizeInBytes > IMAGE_SIZE_LIMIT ? "too big" : "accepted"
  }
  if (sizeInBytes > PAID_PLAN_VIDEO_SIZE_LIMIT) return "too big"
  if (sizeInBytes > FREE_PLAN_VIDEO_SIZE_LIMIT) return "too big on a free plan"
  return "accepted"
}

/**
 * @param {{ caption: string, fileUrl: string, isVideo: boolean }[]} screenshots in the order they
 *   are shown: each image or video under its caption
 */
export function buildScreenshotsBlock(screenshots) {
  const shownScreenshots = screenshots.map(({ caption, fileUrl, isVideo }) =>
    isVideo
      ? `**${caption}**\n\n${fileUrl}`
      : `**${caption}**\n\n![${caption}](${fileUrl})`,
  )
  return [SCREENSHOTS_START, ...shownScreenshots, SCREENSHOTS_END].join("\n\n")
}

/**
 * @param {string} text
 * @param {string} screenshotsBlock
 * @returns {string | null} the text with the block of an earlier run replaced, or null when it has none
 */
function replaceEarlierBlock(text, screenshotsBlock) {
  const blockStart = text.indexOf(SCREENSHOTS_START)
  const blockEnd =
    blockStart === -1 ? -1 : text.indexOf(SCREENSHOTS_END, blockStart)
  if (blockEnd === -1) return null
  return (
    text.slice(0, blockStart) +
    screenshotsBlock +
    text.slice(blockEnd + SCREENSHOTS_END.length)
  )
}

/**
 * @param {string} description the pull request description as it is now
 * @param {string} screenshotsBlock from buildScreenshotsBlock
 * @param {string | null} configuredPlaceholder from the repo's settings, null when it names none
 * @returns {{ text: string, place: "earlier block" | "configured placeholder" | "start marker" | "end section" }}
 */
export function placeScreenshotsInDescription(
  description,
  screenshotsBlock,
  configuredPlaceholder,
) {
  const descriptionWithEarlierBlockReplaced = replaceEarlierBlock(
    description,
    screenshotsBlock,
  )
  if (descriptionWithEarlierBlockReplaced !== null) {
    return { text: descriptionWithEarlierBlockReplaced, place: "earlier block" }
  }
  // A function as replacement, so that a "$" in the block is written as it is.
  if (configuredPlaceholder && description.includes(configuredPlaceholder)) {
    return {
      text: description.replace(configuredPlaceholder, () => screenshotsBlock),
      place: "configured placeholder",
    }
  }
  if (description.includes(SCREENSHOTS_START)) {
    return {
      text: description.replace(SCREENSHOTS_START, () => screenshotsBlock),
      place: "start marker",
    }
  }
  return {
    text: `${description.trimEnd()}\n\n## Screenshots\n\n${screenshotsBlock}\n`,
    place: "end section",
  }
}

/**
 * @param {string} commentBody a review comment the signed-in user wrote
 * @param {string} screenshotsBlock from buildScreenshotsBlock
 */
export function placeScreenshotsInComment(commentBody, screenshotsBlock) {
  return (
    replaceEarlierBlock(commentBody, screenshotsBlock) ??
    `${commentBody.trimEnd()}\n\n${screenshotsBlock}`
  )
}
