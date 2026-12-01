// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  checkJsonText,
  filledText,
  listOf,
  objectOf,
  oneOf,
  optional,
  regularExpressionSource,
  tableOf,
  textMatching,
  trueOrFalse,
  wholeNumber,
} from "../scripts/lib/shape.mjs"

const findingsShape = objectOf({
  step: oneOf(["simplify", "review"]),
  target: objectOf({
    base: textMatching(/^[0-9a-f]+$/, "a commit hash"),
    head: filledText,
  }),
  findings: listOf(
    objectOf({
      title: filledText,
      options: optional(listOf(filledText, { atLeast: 2, atMost: 4 })),
      decidedInBrief: optional(trueOrFalse),
    }),
  ),
  ports: optional(tableOf(wholeNumber)),
  tests: optional(listOf(filledText, { atLeast: 1 })),
})

test("a file of the right shape has no problem, with or without its optional fields", () => {
  assert.deepEqual(
    checkJsonText(
      JSON.stringify({
        step: "review",
        target: { base: "a1b2c3d", head: "e4f5a6b" },
        findings: [
          { title: "Reuse formatDate", options: ["yes", "no"] },
          { title: "Name the constant", decidedInBrief: true },
        ],
        ports: { storybook: 6008 },
        tests: ["renders the day header"],
      }),
      findingsShape,
    ).problems,
    [],
  )
  const minimal = {
    step: "simplify",
    target: { base: "a1", head: "b" },
    findings: [],
  }
  assert.deepEqual(checkJsonText(JSON.stringify(minimal), findingsShape), {
    problems: [],
    content: minimal,
  })
})

test("every problem is listed, each naming its field by its path", () => {
  assert.deepEqual(
    checkJsonText(
      JSON.stringify({
        step: "lint",
        target: { base: " ", head: 3 },
        findings: [
          { title: "", options: ["only one"], decidedInBrief: "yes", extra: 1 },
          "not an object",
        ],
        ports: { storybook: -1, vite: 5173.5 },
        tests: [],
        note: "x",
      }),
      findingsShape,
    ).problems,
    [
      '"note" is not a known field',
      '"step" must be one of simplify, review',
      '"target.base" must be a commit hash',
      '"target.head" must be a non-empty text',
      '"findings[0].extra" is not a known field',
      '"findings[0].title" must be a non-empty text',
      '"findings[0].options" must hold 2 to 4 item(s), it holds 1',
      '"findings[0].decidedInBrief" must be true or false',
      '"findings[1]" must be an object',
      '"ports.storybook" must be a whole number',
      '"ports.vite" must be a whole number',
      '"tests" must hold at least 1 item(s), it holds 0',
    ],
  )
  assert.deepEqual(
    checkJsonText('{"step": 4, "findings": {}, "ports": []}', findingsShape)
      .problems,
    [
      '"step" must be one of simplify, review',
      '"target" is missing',
      '"findings" must be a list',
      '"ports" must be an object',
    ],
  )
})

test("a file that is not an object, or not JSON, is refused as a whole", () => {
  assert.deepEqual(checkJsonText("[]", findingsShape), {
    problems: ["the file must be an object"],
    content: [],
  })
  assert.deepEqual(checkJsonText("null", findingsShape).problems, [
    "the file must be an object",
  ])
  const { problems, content } = checkJsonText("{ step: ", findingsShape)
  assert.equal(content, null)
  assert.equal(problems.length, 1)
  assert.match(problems[0], /^the file is not JSON: /)
})

test("a regular expression is a text that can be compiled", () => {
  assert.deepEqual(
    ["^(feat|fix)\\(\\w+\\): .+$", "^(feat|fix\\(", "", 3].map(
      (value) => regularExpressionSource(value, "commitPattern").length,
    ),
    [0, 1, 1, 1],
  )
})
