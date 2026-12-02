// @ts-check
// The inbox of a plan from a shell: pr-tree inbox add, list and done, run as processes.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"
import { ISO_TIME } from "./support/temporaryRepo.mjs"

test("an item given in the chat is kept as a file, listed until it is consumed, and consumed once", (testContext) => {
  const { repo, planFolder } = createRepoWithFilledPlan(testContext)
  /** @param {string[]} words what follows "pr-tree inbox" */
  const runInbox = (...words) => repo.runPrTree("", "inbox", ...words)
  assert.equal(
    runInbox("list", "NC-1499").output,
    "The inbox of NC-1499 holds nothing to act on.\n",
  )
  assert.equal(
    runInbox("list", "NC-1499", "--all").output,
    "The inbox of NC-1499 holds nothing.\n",
  )

  const added = [
    ["--type", "plan-correction", "--leaf", "4.2", "--words", "Split it."],
    ["--type", "plan-setting", "--setting", "agentsPerWave", "--value", "3"],
    ["--type", "plan-setting", "--setting", "tool", "--value", "codex"],
    ["--type", "plan-answer", "--question", "p1", "--option", "1"],
    ["--type", "wave-picked", "--leaves", "4.1,4.2"],
    ["--type", "plan-approved", "--authorization", "Go ahead."],
  ].map((words) => runInbox("add", "NC-1499", ...words))
  assert.deepEqual(
    added.map(({ exitCode, errorOutput }) => [exitCode, errorOutput]),
    added.map(() => [0, ""]),
  )
  const files = fs.readdirSync(path.join(planFolder, "inbox")).sort()
  assert.equal(files.length, 6)
  assert.match(files[0], /^\d{8}T\d{9}Z-plan-correction-[0-9a-f]{6}\.json$/)
  const [correction] = files.map((file) =>
    JSON.parse(fs.readFileSync(path.join(planFolder, "inbox", file), "utf8")),
  )
  assert.match(correction.at, ISO_TIME)
  assert.deepEqual(
    { ...correction, at: undefined },
    {
      id: files[0].replace(".json", ""),
      at: undefined,
      via: "chat",
      type: "plan-correction",
      leaf: "4.2",
      words: "Split it.",
    },
  )
  assert.equal(
    added[0].output,
    `Kept in the inbox of NC-1499: ${correction.id} (plan-correction, via the chat): leaf: "4.2", words: "Split it."\n`,
  )
  const listed = runInbox("list", "NC-1499").output.trim().split("\n")
  assert.deepEqual(
    listed.map((line) => line.replace(/^\S+ /, "")),
    [
      '(plan-correction, via the chat): leaf: "4.2", words: "Split it."',
      '(plan-setting, via the chat): setting: "agentsPerWave", value: 3',
      '(plan-setting, via the chat): setting: "tool", value: "codex"',
      '(plan-answer, via the chat): question: "p1", option: 1',
      '(wave-picked, via the chat): leaves: ["4.1","4.2"]',
      `(plan-approved, via the chat): authorization: "Go ahead.", planHash: "${JSON.parse(listed[5].match(/planHash: (".*")$/)?.[1] ?? '""')}"`,
    ],
  )
  assert.match(listed[5], /planHash: "[0-9a-f]{64}"$/)

  assert.equal(
    runInbox("done", "NC-1499", correction.id).output,
    `The item ${correction.id} is consumed.\n`,
  )
  assert.deepEqual(runInbox("done", "NC-1499", correction.id), {
    exitCode: 2,
    output: "",
    errorOutput: `The inbox of NC-1499 has no item "${correction.id}" to act on: see pr-tree inbox list NC-1499.\n`,
  })
  assert.equal(runInbox("list", "NC-1499").output.trim().split("\n").length, 5)
  assert.match(
    runInbox("list", "NC-1499", "--all").output,
    new RegExp(
      `^${correction.id} \\(plan-correction, via the chat, consumed \\d{4}-.*Z\\): `,
    ),
  )
})

test("an item of the wrong shape is refused with every reason, and nothing is kept", (testContext) => {
  const { repo, planFolder } = createRepoWithFilledPlan(testContext)
  /** @param {string[]} words what follows "pr-tree inbox add NC-1499" */
  const refuse = (...words) =>
    repo.runPrTree("", "inbox", "add", "NC-1499", ...words).errorOutput
  const typeRefused =
    'The item is refused:\n- "type" must be one of plan-correction, plan-setting, plan-answer, plan-approved, wave-picked, changes-requested\n'
  assert.deepEqual(
    [
      refuse("--words", "Split it."),
      refuse("--type", "answer", "--words", "Yes."),
      refuse("--type", "plan-correction", "--leaf", "four", "--option", "x"),
      refuse("--type", "plan-setting", "--setting", "colour", "--value", " "),
      refuse("--type", "wave-picked", "--leaves", "4.1,"),
    ],
    [
      typeRefused,
      typeRefused,
      'The item is refused:\n- "option" is not a known field\n- "leaf" must be a leaf id made of numbers and dots, such as 4.2\n- "words" is missing\n',
      'The item is refused:\n- "setting" must be one of tool, lineTarget, lineLimit, agentsPerWave\n- "value" must be a whole number or a non-empty text\n',
      'The item is refused:\n- "leaves[1]" must be a leaf id made of numbers and dots, such as 4.2\n',
    ],
  )
  assert.equal(fs.existsSync(path.join(planFolder, "inbox")), false)
})
