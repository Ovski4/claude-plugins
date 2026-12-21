// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { ORCHESTRATOR_ITEM_TYPES } from "../scripts/lib/orchestratorQueue.mjs"
import { LEAF_FIELD_NAMES, LEAF_SHAPE } from "../scripts/lib/plan.mjs"
import { PLAN_RULES } from "../scripts/lib/planRules/ruleCatalog.mjs"
import { checkJsonText } from "../scripts/lib/shape.mjs"
import {
  listCommandsNamed,
  listUnknownCommands,
} from "./support/commandsNamed.mjs"

/** @param {string} fileName */
const readInstructions = (fileName) =>
  fs.readFileSync(
    path.join(import.meta.dirname, "..", "instructions", fileName),
    "utf8",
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

test("the whole leaf plan.md gives as an example is one plan.json takes", () => {
  const [, leafOfExample] =
    readInstructions("plan.md").match(/\n```json\n(\{.*?\n\})\n```\n/s) ?? []
  assert.deepEqual(checkJsonText(leafOfExample, LEAF_SHAPE).problems, [])
})
