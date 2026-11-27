import assert from "node:assert/strict"
import test from "node:test"

import {
  buildScreenshotsBlock,
  checkFileSize,
  placeScreenshotsInComment,
  placeScreenshotsInDescription,
  readFileKind,
} from "../scripts/lib/screenshotsBlock.mjs"

const TEMPLATE_PLACEHOLDER =
  "- <!-- SCREENSHOT PLACEHOLDER -->\n  ![screenshot](<!-- url -->)"

const SCREENSHOTS_BLOCK = buildScreenshotsBlock([
  {
    caption: "Editor, Continuous mode",
    fileUrl: "https://github.com/user-attachments/assets/aaa-111",
    isVideo: false,
  },
  {
    caption: "Editor, Period mode",
    fileUrl: "https://github.com/user-attachments/assets/bbb-222",
    isVideo: false,
  },
])

test("the block shows each caption above its image, in order, between the markers", () => {
  assert.equal(
    SCREENSHOTS_BLOCK,
    "<!-- screenshots -->\n\n" +
      "**Editor, Continuous mode**\n\n![Editor, Continuous mode](https://github.com/user-attachments/assets/aaa-111)\n\n" +
      "**Editor, Period mode**\n\n![Editor, Period mode](https://github.com/user-attachments/assets/bbb-222)\n\n" +
      "<!-- /screenshots -->",
  )
})

test("a video shows its link alone under its caption, so that GitHub plays it", () => {
  assert.equal(
    buildScreenshotsBlock([
      {
        caption: "Deleting a floor, before and after the fix",
        fileUrl: "https://github.com/user-attachments/assets/ccc-333",
        isVideo: true,
      },
    ]),
    "<!-- screenshots -->\n\n" +
      "**Deleting a floor, before and after the fix**\n\nhttps://github.com/user-attachments/assets/ccc-333\n\n" +
      "<!-- /screenshots -->",
  )
})

test("mp4, mov and webm files are videos, png files are images, whatever the case; others are refused", () => {
  assert.deepEqual(
    [
      "clip.mp4",
      "clip.MOV",
      "dir/clip.webm",
      "shot.png",
      "mp4.PNG",
      "clip.m4v",
      "clip",
    ].map(readFileKind),
    ["video", "video", "video", "image", "image", null, null],
  )
})

test("an image over 10 MB is too big; a video over 10 MB only on a free plan, over 100 MB always", () => {
  const megabytes = (/** @type {number} */ count) => count * 1024 * 1024
  assert.deepEqual(
    [
      checkFileSize("image", megabytes(10)),
      checkFileSize("image", megabytes(10) + 1),
      checkFileSize("video", megabytes(10)),
      checkFileSize("video", megabytes(10) + 1),
      checkFileSize("video", megabytes(100)),
      checkFileSize("video", megabytes(100) + 1),
    ],
    [
      "accepted",
      "too big",
      "accepted",
      "too big on a free plan",
      "too big on a free plan",
      "too big",
    ],
  )
})

test("a description without marker gets a Screenshots section at the end", () => {
  assert.deepEqual(
    placeScreenshotsInDescription(
      "## Summary\n\nText.\n\n",
      SCREENSHOTS_BLOCK,
      null,
    ),
    {
      text: `## Summary\n\nText.\n\n## Screenshots\n\n${SCREENSHOTS_BLOCK}\n`,
      place: "end section",
    },
  )
})

test("a lone start marker is replaced where it stands", () => {
  assert.deepEqual(
    placeScreenshotsInDescription(
      "## Tests\n\n<!-- screenshots -->\n\n## Notes",
      SCREENSHOTS_BLOCK,
      null,
    ),
    {
      text: `## Tests\n\n${SCREENSHOTS_BLOCK}\n\n## Notes`,
      place: "start marker",
    },
  )
})

test("the block of an earlier run is replaced, not added to", () => {
  const earlierBlock =
    "<!-- screenshots -->\n\n![old](https://github.com/user-attachments/assets/old)\n\n<!-- /screenshots -->"
  assert.deepEqual(
    placeScreenshotsInDescription(
      `## Tests\n\n${earlierBlock}\n\n## Notes`,
      SCREENSHOTS_BLOCK,
      TEMPLATE_PLACEHOLDER,
    ),
    {
      text: `## Tests\n\n${SCREENSHOTS_BLOCK}\n\n## Notes`,
      place: "earlier block",
    },
  )
})

test("the placeholder named in the repo's settings is replaced, and the block keeps its $ signs", () => {
  const blockWithDollar =
    "<!-- screenshots -->\n\n**Price in $**\n\n<!-- /screenshots -->"
  assert.deepEqual(
    placeScreenshotsInDescription(
      `## Changes\n\n${TEMPLATE_PLACEHOLDER}\n\n## Impacts`,
      blockWithDollar,
      TEMPLATE_PLACEHOLDER,
    ),
    {
      text: `## Changes\n\n${blockWithDollar}\n\n## Impacts`,
      place: "configured placeholder",
    },
  )
})

test("a configured placeholder missing from the description leads to the end section", () => {
  assert.equal(
    placeScreenshotsInDescription(
      "## Summary",
      SCREENSHOTS_BLOCK,
      TEMPLATE_PLACEHOLDER,
    ).place,
    "end section",
  )
})

test("a review comment gets the block at its end without heading, and only once over two runs", () => {
  const commentWithScreenshots = placeScreenshotsInComment(
    "Labels are cut on a phone.\n",
    SCREENSHOTS_BLOCK,
  )
  assert.equal(
    commentWithScreenshots,
    `Labels are cut on a phone.\n\n${SCREENSHOTS_BLOCK}`,
  )
  assert.equal(
    placeScreenshotsInComment(commentWithScreenshots, SCREENSHOTS_BLOCK),
    commentWithScreenshots,
  )
})
