// @ts-check
// Reads a script's arguments: the words before the first `--option` are positional, and each
// option takes the number of values its script declares.

/**
 * @param {string[]} commandLineArguments
 * @param {Record<string, number>} valueCountByOption e.g. `{ "--about": 1, "--file-about": 2, "--json": 0 }`
 * @returns {{ positionals: string[], valuesByOption: Map<string, string[][]> }}
 *   `valuesByOption` holds one entry per time the option was given: `--source-path a --source-path b`
 *   gives `[["a"], ["b"]]`
 * @throws {Error} on an unknown option or an option missing a value
 */
export function parseCommandLine(commandLineArguments, valueCountByOption) {
  const positionals = []
  /** @type {Map<string, string[][]>} */
  const valuesByOption = new Map()
  let position = 0
  while (position < commandLineArguments.length) {
    const word = commandLineArguments[position]
    if (!word.startsWith("--")) {
      if (valuesByOption.size > 0) {
        throw new Error(`Unexpected argument after the options: ${word}`)
      }
      positionals.push(word)
      position += 1
      continue
    }
    const valueCount = valueCountByOption[word]
    if (valueCount === undefined) throw new Error(`Unknown option: ${word}`)
    const values = commandLineArguments.slice(
      position + 1,
      position + 1 + valueCount,
    )
    if (values.length < valueCount) {
      throw new Error(`${word} needs ${valueCount} value(s).`)
    }
    valuesByOption.set(word, [...(valuesByOption.get(word) ?? []), values])
    position += 1 + valueCount
  }
  return { positionals, valuesByOption }
}

/**
 * @param {Map<string, string[][]>} valuesByOption
 * @param {string} option an option taking one value
 * @returns {string | undefined} its value the last time it was given
 */
export function readSingleValue(valuesByOption, option) {
  return valuesByOption.get(option)?.at(-1)?.[0]
}

/**
 * @param {Map<string, string[][]>} valuesByOption
 * @param {string} option an option taking a JSON object
 * @returns {Record<string, unknown> | undefined}
 * @throws {Error} when the value is not a JSON object
 */
export function readJsonObjectValue(valuesByOption, option) {
  const text = readSingleValue(valuesByOption, option)
  if (text === undefined) return undefined
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error(`${option} must be JSON: ${text}`)
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${option} must be a JSON object: ${text}`)
  }
  return value
}
