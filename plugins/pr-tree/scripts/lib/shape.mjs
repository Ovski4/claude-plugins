// @ts-check
// Checks the shape of a JSON file a person or a model wrote (the settings, a plan, a
// findings file, a report) and lists every problem, each naming its field the way one
// would type it: "findings[2].commit.sha" must be a non-empty text.
// A shape is built from the checks below; the rules that need more than the file itself
// (a commit that must be on a branch) are checked by the module that owns the file.

/**
 * @typedef {(value: unknown, where: string) => string[]} ShapeCheck
 * Lists what is wrong with a value. `where` is the path of the value in its file,
 * "lineCap.target", and "" for the file as a whole.
 */

/** @type {WeakSet<ShapeCheck>} */
const checksOfOptionalFields = new WeakSet()

/** @param {string} where */
const quoteField = (where) => (where === "" ? "the file" : `"${where}"`)

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isPlainObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * @param {(value: unknown) => boolean} isRight
 * @param {string} expectation what the value must be: "a whole number"
 * @returns {ShapeCheck}
 */
const mustBe = (isRight, expectation) => (value, where) =>
  isRight(value) ? [] : [`${quoteField(where)} must be ${expectation}`]

/** A text that says something: "" and "   " are refused. */
export const filledText = mustBe(
  (value) => typeof value === "string" && value.trim() !== "",
  "a non-empty text",
)

/**
 * A text of a given form.
 * @param {RegExp} pattern
 * @param {string} expectation what the text must be: "a leaf id such as 4.2"
 * @returns {ShapeCheck}
 */
export const textMatching = (pattern, expectation) =>
  mustBe(
    (value) => typeof value === "string" && pattern.test(value),
    expectation,
  )

/**
 * @param {unknown} value
 * @returns {boolean} whether it is the source of a regular expression: "^feat: .+$"
 */
function isRegularExpressionSource(value) {
  try {
    return (
      typeof value === "string" && value !== "" && Boolean(new RegExp(value))
    )
  } catch {
    return false
  }
}

/** The source of a regular expression, as `new RegExp` takes it. */
export const regularExpressionSource = mustBe(
  isRegularExpressionSource,
  "a regular expression",
)

/** 0, 1, 2…: a count, a number of lines, a port. */
export const wholeNumber = mustBe(
  (value) => Number.isInteger(value) && /** @type {number} */ (value) >= 0,
  "a whole number",
)

/** 0, 0.5, 1: a share. */
export const numberFromZeroToOne = mustBe(
  (value) => typeof value === "number" && value >= 0 && value <= 1,
  "a number from 0 to 1",
)

export const trueOrFalse = mustBe(
  (value) => typeof value === "boolean",
  "true or false",
)

/**
 * @param {readonly string[]} allowedValues
 * @returns {ShapeCheck}
 */
export const oneOf = (allowedValues) =>
  mustBe(
    (value) => typeof value === "string" && allowedValues.includes(value),
    `one of ${allowedValues.join(", ")}`,
  )

/**
 * A list whose every item passes a check.
 * @param {ShapeCheck} itemCheck
 * @param {{ atLeast?: number, atMost?: number }} [size] how many items the list may hold
 * @returns {ShapeCheck}
 */
export function listOf(itemCheck, { atLeast = 0, atMost = Infinity } = {}) {
  return (value, where) => {
    if (!Array.isArray(value)) return [`${quoteField(where)} must be a list`]
    if (value.length < atLeast || value.length > atMost)
      return [
        `${quoteField(where)} must hold ${
          atMost === Infinity
            ? `at least ${atLeast}`
            : `${atLeast} to ${atMost}`
        } item(s), it holds ${value.length}`,
      ]
    return value.flatMap((item, index) => itemCheck(item, `${where}[${index}]`))
  }
}

/** @param {string} where @param {string} key */
const joinPath = (where, key) => (where === "" ? key : `${where}.${key}`)

/**
 * An object used as a table: any key, every value passing the same check
 * (the packages of the settings, keyed by their name).
 * @param {ShapeCheck} valueCheck
 * @returns {ShapeCheck}
 */
export function tableOf(valueCheck) {
  return (value, where) =>
    isPlainObject(value)
      ? Object.entries(value).flatMap(([key, entry]) =>
          valueCheck(entry, joinPath(where, key)),
        )
      : [`${quoteField(where)} must be an object`]
}

/**
 * Marks a field that may be left out of its object.
 * @param {ShapeCheck} check what the field must be when it is there
 * @returns {ShapeCheck}
 */
export function optional(check) {
  /** @type {ShapeCheck} */
  const checkWhenPresent = (value, where) => check(value, where)
  checksOfOptionalFields.add(checkWhenPresent)
  return checkWhenPresent
}

/**
 * An object with these fields and no other: a field the shape does not name is a problem,
 * so that a misspelt setting is not silently ignored.
 * @param {Record<string, ShapeCheck>} fieldChecks
 * @returns {ShapeCheck}
 */
export function objectOf(fieldChecks) {
  return (value, where) => {
    if (!isPlainObject(value)) return [`${quoteField(where)} must be an object`]
    const unknownFields = Object.keys(value)
      .filter((key) => !Object.hasOwn(fieldChecks, key))
      .map((key) => `${quoteField(joinPath(where, key))} is not a known field`)
    const fieldProblems = Object.entries(fieldChecks).flatMap(
      ([key, check]) => {
        const field = joinPath(where, key)
        if (value[key] === undefined)
          return checksOfOptionalFields.has(check)
            ? []
            : [`${quoteField(field)} is missing`]
        return check(value[key], field)
      },
    )
    return [...unknownFields, ...fieldProblems]
  }
}

/**
 * What is wrong with the content of a JSON file, read as text.
 * @param {string} fileText
 * @param {ShapeCheck} shape
 * @returns {{ problems: string[], content: unknown }} `content` is what the file holds
 *   when it is JSON, null otherwise
 */
export function checkJsonText(fileText, shape) {
  let content
  try {
    content = JSON.parse(fileText)
  } catch (error) {
    return {
      problems: [
        `the file is not JSON: ${/** @type {Error} */ (error).message}`,
      ],
      content: null,
    }
  }
  return { problems: shape(content, ""), content }
}

/**
 * @template Value
 * @param {Value[]} values
 * @returns {Value[]} each value that is there more than once, named once
 */
export const listRepeatedValues = (values) => [
  ...new Set(values.filter((value, index) => values.indexOf(value) !== index)),
]

/**
 * @param {string[]} values
 * @returns {string} the values in one line, or the word that says there is none
 */
export const joinOrNone = (values) => values.join(", ") || "none"
