// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { COMMAND_NAMES } from "../scripts/cli.mjs"

const PLUGIN_ROOT = path.join(import.meta.dirname, "..")
const SKILLS = [
  { name: "pr-tree-plan", instructions: "instructions/plan.md" },
  { name: "pr-tree-run", instructions: "instructions/run.md" },
]

/** @param {string} file from the plugin's root */
const readPluginFile = (file) =>
  fs.readFileSync(path.join(PLUGIN_ROOT, file), "utf8")

/**
 * @param {string} text
 * @returns {string[]} its sentences long enough to be a rule, without Markdown marks
 */
const listSentences = (text) =>
  text
    .replaceAll(/[*`]/g, "")
    .split(/(?<=[.:])\s+|\n/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 60)

test("the plugin gives Claude Code the two skills of its adapter", () => {
  const { skills: skillsFolder } = JSON.parse(
    readPluginFile(".claude-plugin/plugin.json"),
  )
  assert.equal(skillsFolder, "./adapters/claude-code/skills/")
  assert.deepEqual(
    fs.readdirSync(path.join(PLUGIN_ROOT, skillsFolder)).sort(),
    ["pr-tree-plan", "pr-tree-run"],
  )
})

for (const { name, instructions } of SKILLS)
  test(`the skill ${name} points to its instructions, names only commands the CLI has and repeats no rule`, () => {
    const skill = readPluginFile(`adapters/claude-code/skills/${name}/SKILL.md`)
    assert.match(
      skill,
      new RegExp(
        `^---\\nname: ${name}\\ndescription: .{80,}\\nargument-hint: `,
      ),
    )
    assert.ok(skill.includes(`\${CLAUDE_PLUGIN_ROOT}/${instructions}`))
    assert.ok(skill.includes("node ${CLAUDE_PLUGIN_ROOT}/bin/pr-tree.mjs"))
    assert.deepEqual(
      [...skill.matchAll(/`pr-tree ([a-z][a-z -]*)/g)]
        .map(([, words]) => words.trim())
        .filter(
          (words) =>
            !COMMAND_NAMES.some((commandName) =>
              `${words} `.startsWith(`${commandName} `),
            ),
        ),
      [],
    )
    const sentencesOfInstructions = listSentences(readPluginFile(instructions))
    assert.deepEqual(
      listSentences(skill).filter((sentence) =>
        sentencesOfInstructions.includes(sentence),
      ),
      [],
    )
    assert.ok(skill.split("\n").length <= 40)
  })
