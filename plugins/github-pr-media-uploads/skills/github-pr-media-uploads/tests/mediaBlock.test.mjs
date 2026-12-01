import assert from "node:assert/strict"
import test from "node:test"

import {
  buildMediaBlock,
  chooseSectionHeading,
  placeMediaInComment,
  placeMediaInDescription,
} from "../scripts/lib/mediaBlock.mjs"

const TEMPLATE_PLACEHOLDER =
  "- <!-- SCREENSHOT PLACEHOLDER -->\n  ![screenshot](<!-- url -->)"

const MEDIA_BLOCK = buildMediaBlock([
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
    MEDIA_BLOCK,
    "<!-- screenshots -->\n\n" +
      "**Editor, Continuous mode**\n\n![Editor, Continuous mode](https://github.com/user-attachments/assets/aaa-111)\n\n" +
      "**Editor, Period mode**\n\n![Editor, Period mode](https://github.com/user-attachments/assets/bbb-222)\n\n" +
      "<!-- /screenshots -->",
  )
})

test("a video shows its link alone under its caption, so that GitHub plays it", () => {
  assert.equal(
    buildMediaBlock([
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

test("a description without marker gets a Screenshots section at the end", () => {
  assert.deepEqual(
    placeMediaInDescription("## Summary\n\nText.\n\n", MEDIA_BLOCK, null),
    {
      text: `## Summary\n\nText.\n\n## Screenshots\n\n${MEDIA_BLOCK}\n`,
      place: "end section",
    },
  )
})

test("the section added at the end is named after what the block holds", () => {
  const screenshot = { isVideo: false }
  const video = { isVideo: true }
  assert.deepEqual(
    [[screenshot], [video, video], [screenshot, video]].map(
      chooseSectionHeading,
    ),
    ["Screenshots", "Videos", "Screenshots and videos"],
  )
  assert.equal(
    placeMediaInDescription("Text.", MEDIA_BLOCK, null, "Videos").text,
    `Text.\n\n## Videos\n\n${MEDIA_BLOCK}\n`,
  )
})

test("a lone start marker is replaced where it stands", () => {
  assert.deepEqual(
    placeMediaInDescription(
      "## Tests\n\n<!-- screenshots -->\n\n## Notes",
      MEDIA_BLOCK,
      null,
    ),
    {
      text: `## Tests\n\n${MEDIA_BLOCK}\n\n## Notes`,
      place: "start marker",
    },
  )
})

test("the block of an earlier run is replaced, not added to", () => {
  const earlierBlock =
    "<!-- screenshots -->\n\n![old](https://github.com/user-attachments/assets/old)\n\n<!-- /screenshots -->"
  assert.deepEqual(
    placeMediaInDescription(
      `## Tests\n\n${earlierBlock}\n\n## Notes`,
      MEDIA_BLOCK,
      TEMPLATE_PLACEHOLDER,
    ),
    {
      text: `## Tests\n\n${MEDIA_BLOCK}\n\n## Notes`,
      place: "earlier block",
    },
  )
})

test("the placeholder named in the repo's settings is replaced, and the block keeps its $ signs", () => {
  const blockWithDollar =
    "<!-- screenshots -->\n\n**Price in $**\n\n<!-- /screenshots -->"
  assert.deepEqual(
    placeMediaInDescription(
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
    placeMediaInDescription("## Summary", MEDIA_BLOCK, TEMPLATE_PLACEHOLDER)
      .place,
    "end section",
  )
})

test("a review comment gets the block at its end without heading, and only once over two runs", () => {
  const commentWithScreenshots = placeMediaInComment(
    "Labels are cut on a phone.\n",
    MEDIA_BLOCK,
  )
  assert.equal(
    commentWithScreenshots,
    `Labels are cut on a phone.\n\n${MEDIA_BLOCK}`,
  )
  assert.equal(
    placeMediaInComment(commentWithScreenshots, MEDIA_BLOCK),
    commentWithScreenshots,
  )
})
