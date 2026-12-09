// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  CommandFailure,
  failOnProblems,
} from "../scripts/lib/commandFailure.mjs"

test("a command stops only when there is a problem, and lists every one", () => {
  failOnProblems("The settings are refused", [], 2)
  assert.throws(
    () =>
      failOnProblems(
        "The settings are refused",
        ['"language" must be one of fr, en', '"mainBranch" must be a text'],
        2,
      ),
    (error) =>
      error instanceof CommandFailure &&
      error.exitCode === 2 &&
      error.message ===
        'The settings are refused:\n- "language" must be one of fr, en\n- "mainBranch" must be a text',
  )
})
