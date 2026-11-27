// @ts-check
// Uploads screenshots and videos to GitHub through a pull request's comment box, without sending
// any comment: GitHub's API has no upload, its page does. Each upload writes the file's link in the
// box; the links are read back, then the box is emptied so that GitHub doesn't keep them as a draft.

import fs from "node:fs"

const IMAGE_FILE_EXTENSIONS = [".png"]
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

// A minute, plus 2 seconds per megabyte: a 100 MB video sent at 5 Mbit/s takes about 3 minutes.
const BASE_UPLOAD_TIME_LIMIT_MS = 60_000
const UPLOAD_TIME_LIMIT_MS_PER_MEGABYTE = 2_000

/** @param {number} sizeInBytes */
export function computeUploadTimeLimitMs(sizeInBytes) {
  return Math.round(
    BASE_UPLOAD_TIME_LIMIT_MS +
      (sizeInBytes / MEGABYTE) * UPLOAD_TIME_LIMIT_MS_PER_MEGABYTE,
  )
}

const COMMENT_BOX_SELECTOR = "#new_comment_field"
const UPLOADED_FILE_URL_PATTERN =
  /https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]+/g

/**
 * @param {any} page a Playwright page showing the pull request, signed in
 * @param {string[]} files
 * @returns {Promise<{ uploadedFileUrls: string[] } | { fileNotUploaded: string, timeLimitMs: number }>}
 *   the links in the order of files, or the first file whose upload didn't finish in time
 */
export async function uploadFilesThroughCommentBox(page, files) {
  const commentBox = page.locator(COMMENT_BOX_SELECTOR)
  const commentBoxFileInput = page.locator("#fc-new_comment_field")
  try {
    // One file at a time: GitHub inserts each link with the same alt text, so the order of the
    // links is the only way to tell which file is which.
    /** @type {string[]} */
    const uploadedFileUrls = []
    for (const file of files) {
      const timeLimitMs = computeUploadTimeLimitMs(fs.statSync(file).size)
      await commentBoxFileInput.setInputFiles(file)
      const hasUploadFinished = await page
        .waitForFunction(
          /** @param {{ selector: string, linksBefore: number }} arg */
          ({ selector, linksBefore }) => {
            /** @type {HTMLTextAreaElement | null} */
            const commentBox = document.querySelector(selector)
            const linkCount =
              commentBox?.value.match(/user-attachments\/assets\//g)?.length ??
              0
            return linkCount > linksBefore
          },
          {
            selector: COMMENT_BOX_SELECTOR,
            linksBefore: uploadedFileUrls.length,
          },
          { timeout: timeLimitMs },
        )
        .then(() => true)
        .catch(() => false)
      if (!hasUploadFinished) {
        return { fileNotUploaded: file, timeLimitMs }
      }
      const linksInCommentBox =
        (await commentBox.inputValue()).match(UPLOADED_FILE_URL_PATTERN) ?? []
      uploadedFileUrls.push(linksInCommentBox[uploadedFileUrls.length])
    }
    return { uploadedFileUrls }
  } finally {
    await commentBox.fill("")
  }
}
