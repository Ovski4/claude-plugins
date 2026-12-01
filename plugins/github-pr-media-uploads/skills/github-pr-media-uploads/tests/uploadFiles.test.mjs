import assert from "node:assert/strict"
import test from "node:test"

import {
  checkFileSize,
  computeUploadTimeLimitMs,
  readFileKind,
} from "../scripts/lib/uploadFiles.mjs"

test("an upload gets a minute, plus 2 seconds per megabyte", () => {
  assert.deepEqual(
    [0, 1024 * 1024, 100 * 1024 * 1024].map(computeUploadTimeLimitMs),
    [60_000, 62_000, 260_000],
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
