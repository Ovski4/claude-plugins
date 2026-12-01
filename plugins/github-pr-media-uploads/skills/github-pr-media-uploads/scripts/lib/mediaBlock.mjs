// @ts-check
// The block of screenshots and videos, and where it goes. The rules are fixed so that the result
// doesn't depend on the model running the skill.
// In a pull request description, the first of these found is replaced:
// 1. a block between SCREENSHOTS_START and SCREENSHOTS_END, left by an earlier run;
// 2. the placeholder the repo's settings name (lib/repositorySettings.mjs);
// 3. a SCREENSHOTS_START line alone;
// else a section is added at the end, under a heading that says what the block holds.
// In a review comment, the block of an earlier run is replaced, else the block is added at the end.

export const SCREENSHOTS_START = "<!-- screenshots -->"
export const SCREENSHOTS_END = "<!-- /screenshots -->"

/**
 * GitHub plays a video in the page only for a link alone on its line, not inside ![]().
 * @param {{ caption: string, fileUrl: string, isVideo: boolean }[]} files in the order they are
 *   shown: each screenshot or video under its caption
 */
export function buildMediaBlock(files) {
  const shownFiles = files.map(({ caption, fileUrl, isVideo }) =>
    isVideo
      ? `**${caption}**\n\n${fileUrl}`
      : `**${caption}**\n\n![${caption}](${fileUrl})`,
  )
  return [SCREENSHOTS_START, ...shownFiles, SCREENSHOTS_END].join("\n\n")
}

/**
 * @param {{ isVideo: boolean }[]} files the files of the block
 * @returns {"Screenshots" | "Videos" | "Screenshots and videos"}
 */
export function chooseSectionHeading(files) {
  const videoCount = files.filter(({ isVideo }) => isVideo).length
  if (videoCount === 0) return "Screenshots"
  if (videoCount === files.length) return "Videos"
  return "Screenshots and videos"
}

/**
 * @param {string} text
 * @param {string} mediaBlock
 * @returns {string | null} the text with the block of an earlier run replaced, or null when it has none
 */
function replaceEarlierBlock(text, mediaBlock) {
  const blockStart = text.indexOf(SCREENSHOTS_START)
  const blockEnd =
    blockStart === -1 ? -1 : text.indexOf(SCREENSHOTS_END, blockStart)
  if (blockEnd === -1) return null
  return (
    text.slice(0, blockStart) +
    mediaBlock +
    text.slice(blockEnd + SCREENSHOTS_END.length)
  )
}

/**
 * @param {string} description the pull request description as it is now
 * @param {string} mediaBlock from buildMediaBlock
 * @param {string | null} configuredPlaceholder from the repo's settings, null when it names none
 * @param {string} [sectionHeading] from chooseSectionHeading, for a section added at the end
 * @returns {{ text: string, place: "earlier block" | "configured placeholder" | "start marker" | "end section" }}
 */
export function placeMediaInDescription(
  description,
  mediaBlock,
  configuredPlaceholder,
  sectionHeading = "Screenshots",
) {
  const descriptionWithEarlierBlockReplaced = replaceEarlierBlock(
    description,
    mediaBlock,
  )
  if (descriptionWithEarlierBlockReplaced !== null) {
    return { text: descriptionWithEarlierBlockReplaced, place: "earlier block" }
  }
  // A function as replacement, so that a "$" in the block is written as it is.
  if (configuredPlaceholder && description.includes(configuredPlaceholder)) {
    return {
      text: description.replace(configuredPlaceholder, () => mediaBlock),
      place: "configured placeholder",
    }
  }
  if (description.includes(SCREENSHOTS_START)) {
    return {
      text: description.replace(SCREENSHOTS_START, () => mediaBlock),
      place: "start marker",
    }
  }
  return {
    text: `${description.trimEnd()}\n\n## ${sectionHeading}\n\n${mediaBlock}\n`,
    place: "end section",
  }
}

/**
 * @param {string} commentBody a review comment the signed-in user wrote
 * @param {string} mediaBlock from buildMediaBlock
 */
export function placeMediaInComment(commentBody, mediaBlock) {
  return (
    replaceEarlierBlock(commentBody, mediaBlock) ??
    `${commentBody.trimEnd()}\n\n${mediaBlock}`
  )
}
