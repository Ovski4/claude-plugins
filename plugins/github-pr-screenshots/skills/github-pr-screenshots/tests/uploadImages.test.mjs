import assert from "node:assert/strict"
import test from "node:test"

import { computeUploadTimeLimitMs } from "../scripts/lib/uploadImages.mjs"

test("an upload gets a minute, plus 2 seconds per megabyte", () => {
  assert.deepEqual(
    [0, 1024 * 1024, 100 * 1024 * 1024].map(computeUploadTimeLimitMs),
    [60_000, 62_000, 260_000],
  )
})
