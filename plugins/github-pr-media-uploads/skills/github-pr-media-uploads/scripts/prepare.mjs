// @ts-check
// Usage: node scripts/prepare.mjs <owner/repo> <pr-number> [--comment <id>] [--catalog-checked] <file> <caption> [<file> <caption>...]
// Each <file> is a PNG screenshot or a video (.mp4, .mov, .webm), shown under its caption.
// Uploads the files to GitHub through the pull request's comment box, without sending any comment,
// to get their links. Then prepares the change, kept in a pending file, and prints the block of
// screenshots and videos, and where it goes:
// - without --comment, the description with the files placed (rules in
//   lib/mediaBlock.mjs, placeholder from the settings of the repo the script runs from);
// - with --comment <id> (the number after `#r` in a review comment's link), the comment with the
//   files at their end when the signed-in user wrote it, else a reply in its thread.
// - --catalog-checked: says that the pictures filed by the screenshot-catalog plugin (next to a
//   capture.json) were checked to still show the current code. Without it, such a picture is
//   refused. Pictures outside a catalog need no flag.
// Nothing changes on the pull request: apply.mjs writes the change once the user approves.
// Exit codes: 1 wrong arguments (a missing file, a type or size GitHub refuses, a catalog picture
// without --catalog-checked), 2 the browser is
// signed out (run login.mjs), 3 an upload failed.
import fs from "node:fs"
import path from "node:path"
import { openSignedInBrowser, readSignedInGitHubLogin } from "./lib/browser.mjs"
import {
  buildPendingChangeFile,
  parsePullRequestTarget,
  readPullRequestDescription,
  readReviewComment,
} from "./lib/pullRequestText.mjs"
import { readConfiguredScreenshotsPlaceholder } from "./lib/repositorySettings.mjs"
import { listFilesFiledInScreenshotCatalog } from "./lib/catalogPictures.mjs"
import {
  buildMediaBlock,
  chooseSectionHeading,
  placeMediaInComment,
  placeMediaInDescription,
} from "./lib/mediaBlock.mjs"
import {
  ACCEPTED_FILE_EXTENSIONS,
  checkFileSize,
  readFileKind,
  uploadFilesThroughCommentBox,
} from "./lib/uploadFiles.mjs"

const parsedArguments = parsePullRequestTarget(process.argv.slice(2))
const filesAndCaptionsCount = parsedArguments?.otherArguments.length ?? 0
if (
  !parsedArguments ||
  filesAndCaptionsCount === 0 ||
  filesAndCaptionsCount % 2 !== 0
) {
  console.error(
    "Usage: node scripts/prepare.mjs <owner/repo> <pr-number> [--comment <id>] [--catalog-checked] <file> <caption> [<file> <caption>...]",
  )
  process.exit(1)
}
const {
  otherArguments: filesAndCaptions,
  isCatalogChecked,
  ...target
} = parsedArguments
const filesToShow = Array.from(
  { length: filesAndCaptions.length / 2 },
  (_, index) => ({
    file: path.resolve(filesAndCaptions[2 * index]),
    caption: filesAndCaptions[2 * index + 1],
  }),
)
const missingFiles = filesToShow.filter(({ file }) => !fs.existsSync(file))
if (missingFiles.length > 0) {
  console.error(
    `Missing files: ${missingFiles.map(({ file }) => file).join(", ")}`,
  )
  process.exit(1)
}
const filesOfRefusedType = filesToShow.filter(
  ({ file }) => readFileKind(file) === null,
)
if (filesOfRefusedType.length > 0) {
  console.error(
    `Only ${ACCEPTED_FILE_EXTENSIONS.join(", ")} files can be uploaded: ${filesOfRefusedType.map(({ file }) => file).join(", ")}`,
  )
  process.exit(1)
}
const fileSizeChecks = filesToShow.map(({ file }) => ({
  file,
  sizeCheck: checkFileSize(
    /** @type {"image" | "video"} */ (readFileKind(file)),
    fs.statSync(file).size,
  ),
}))
const tooBigFiles = fileSizeChecks.filter(
  ({ sizeCheck }) => sizeCheck === "too big",
)
if (tooBigFiles.length > 0) {
  console.error(
    `Too big for GitHub (10 MB for an image, 100 MB for a video): ${tooBigFiles.map(({ file }) => file).join(", ")}`,
  )
  process.exit(1)
}
const catalogFilesToCheck = isCatalogChecked
  ? []
  : listFilesFiledInScreenshotCatalog(filesToShow.map(({ file }) => file))
if (catalogFilesToCheck.length > 0) {
  console.error(
    [
      "These pictures are filed in a screenshot catalog, and may show code that changed since:",
      ...catalogFilesToCheck.map((file) => `  ${file}`),
      "Check them first (screenshot-catalog: find.mjs --file <file>), then run again with --catalog-checked.",
    ].join("\n"),
  )
  process.exit(1)
}
for (const { file, sizeCheck } of fileSizeChecks) {
  if (sizeCheck === "too big on a free plan") {
    console.error(
      `Warning: ${file} is over 10 MB, GitHub refuses it on a free plan; its upload will then time out.`,
    )
  }
}

// Read before uploading, so that a wrong pull request, comment or settings file fails before any
// file is sent.
const configuredPlaceholder = target.commentId
  ? null
  : readConfiguredScreenshotsPlaceholder()
const description = target.commentId ? null : readPullRequestDescription(target)
const reviewComment = target.commentId ? readReviewComment(target) : null

const browser = await openSignedInBrowser({ visibleWindow: false })
const page = browser.pages()[0] ?? (await browser.newPage())
await page.goto(
  `https://github.com/${target.repository}/pull/${target.pullRequestNumber}`,
  {
    waitUntil: "domcontentloaded",
  },
)
const signedInLogin = await readSignedInGitHubLogin(page)
if (!signedInLogin) {
  await browser.close()
  console.error(
    "The browser is signed out of GitHub: run scripts/login.mjs, then this script again.",
  )
  process.exit(2)
}
const uploadResult = await uploadFilesThroughCommentBox(
  page,
  filesToShow.map(({ file }) => file),
)
await browser.close()
if ("fileNotUploaded" in uploadResult) {
  console.error(
    `Upload of ${uploadResult.fileNotUploaded} didn't finish within ${Math.round(uploadResult.timeLimitMs / 1000)} seconds.`,
  )
  process.exit(3)
}

const uploadedFiles = filesToShow.map(({ caption, file }, index) => ({
  caption,
  fileUrl: uploadResult.uploadedFileUrls[index],
  isVideo: readFileKind(file) === "video",
}))
const mediaBlock = buildMediaBlock(uploadedFiles)
/** @type {import("./lib/pullRequestText.mjs").PendingChange} */
let pendingChange
let placement
if (description !== null) {
  const { text, place } = placeMediaInDescription(
    description,
    mediaBlock,
    configuredPlaceholder,
    chooseSectionHeading(uploadedFiles),
  )
  pendingChange = {
    ...target,
    kind: "description",
    textBefore: description,
    textAfter: text,
  }
  placement = {
    "earlier block":
      "in the description, in place of the screenshots of an earlier run",
    "configured placeholder":
      "in the description, in place of the placeholder named in the repo's settings",
    "start marker":
      "in the description, in place of the <!-- screenshots --> line",
    "end section": `in the description, in a new « ${chooseSectionHeading(uploadedFiles)} » section at the end`,
  }[place]
} else if (reviewComment?.authorLogin === signedInLogin) {
  const textAfter = placeMediaInComment(reviewComment.body, mediaBlock)
  pendingChange = {
    ...target,
    kind: "comment edit",
    textBefore: reviewComment.body,
    textAfter,
  }
  placement = `at the end of review comment ${target.commentId}, which ${signedInLogin} wrote`
} else {
  pendingChange = {
    ...target,
    kind: "comment reply",
    textBefore: null,
    textAfter: mediaBlock,
  }
  placement = `as a reply to review comment ${target.commentId}, written by ${reviewComment?.authorLogin}`
}

const pendingChangeFile = buildPendingChangeFile(target)
fs.mkdirSync(path.dirname(pendingChangeFile), { recursive: true })
fs.writeFileSync(pendingChangeFile, JSON.stringify(pendingChange))
console.log(
  `Block of screenshots and videos, to be written ${placement}:\n\n${mediaBlock}`,
)
