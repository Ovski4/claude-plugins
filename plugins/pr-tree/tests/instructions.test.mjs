// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { COMMAND_NAMES } from "../scripts/cli.mjs"
import { ORCHESTRATOR_ITEM_TYPES } from "../scripts/lib/orchestratorQueue.mjs"
import { LEAF_FIELD_NAMES } from "../scripts/lib/plan.mjs"
import { PLAN_RULES } from "../scripts/lib/planRules/ruleCatalog.mjs"

/** @param {string} fileName */
const readInstructions = (fileName) =>
  fs.readFileSync(
    path.join(import.meta.dirname, "..", "instructions", fileName),
    "utf8",
  )

/**
 * @param {string} instructions
 * @returns {string[]} each `pr-tree …` the text gives as a command, cut after the words
 *   that can name it: "plan render week-view" for `pr-tree plan render week-view --x`
 */
const listCommandsNamed = (instructions) =>
  [...instructions.matchAll(/`pr-tree ([a-z][a-z -]*)/g)].map(([, words]) =>
    words.trim(),
  )

/**
 * @param {string} instructions
 * @returns {string[]} the commands it names that the CLI does not have
 */
const listUnknownCommands = (instructions) =>
  listCommandsNamed(instructions).filter(
    (words) =>
      !COMMAND_NAMES.some((commandName) =>
        `${words} `.startsWith(`${commandName} `),
      ),
  )

test("run.md has a line for each item of the orchestrator's queue, and names only commands the CLI has", () => {
  const instructions = readInstructions("run.md")
  assert.deepEqual(
    ORCHESTRATOR_ITEM_TYPES.filter(
      (type) => !instructions.includes(`\n| \`${type}\` `),
    ),
    [],
  )
  assert.deepEqual(listUnknownCommands(instructions), [])
  assert.ok(listCommandsNamed(instructions).length > 20)
})

test("plan.md names each field of a leaf and each rule of the plan, and only commands the CLI has", () => {
  const instructions = readInstructions("plan.md")
  assert.deepEqual(
    LEAF_FIELD_NAMES.filter((field) => !instructions.includes(`\`${field}\``)),
    [],
  )
  assert.deepEqual(
    PLAN_RULES.filter(({ id }) => !instructions.includes(`**${id}**`)).map(
      ({ id }) => id,
    ),
    [],
  )
  assert.deepEqual(listUnknownCommands(instructions), [])
})
