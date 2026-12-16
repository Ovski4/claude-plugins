// @ts-check
// The placeholders a repo may write in the setup and check commands of its settings,
// "pnpm exec oxlint {files}", and how each is replaced before the command runs.
import path from "node:path"

/**
 * What each placeholder becomes.
 * Each value is quoted for the shell, so that a space in a path cannot split it.
 * - `mainCheckout`: the absolute path of the main checkout of the repo.
 * - `package`: the name of the leaf's package, as the settings key it: "frontend".
 * - `files`: the files the leaf changed that still exist, shell-quoted, space-separated.
 * - `testFiles`: the test files of the touched area, same format: the changed test files,
 *   the test files that sit beside a changed file, and those that name a changed file by
 *   a relative path, from its folder or the folder above it ("auth.test.ts" importing
 *   "./cases/login.js" when "cases/login.ts" changed).
 * - `slot`: the number of the agent's slot, 0 for the first agent running.
 * A port is written "port.<name>", <name> being a key of "agentSlots.ports".
 */
const FIXED_PLACEHOLDERS = /** @type {const} */ ([
  "mainCheckout",
  "package",
  "files",
  "testFiles",
  "slot",
])
const PORT_PLACEHOLDER_PREFIX = "port."

// "${HOME}" is the shell's own variable, not a placeholder.
const PLACEHOLDER_PATTERN = /(?<!\$)\{([A-Za-z][\w.-]*)\}/g

/** @param {string} command */
const listPlaceholders = (command) =>
  [...command.matchAll(PLACEHOLDER_PATTERN)].map((match) => match[1])

/**
 * The placeholders of a command that nothing will replace.
 * @param {string} command
 * @param {string[]} portNames the keys of "agentSlots.ports"
 */
export function listUnknownPlaceholders(command, portNames) {
  const knownPlaceholders = [
    ...FIXED_PLACEHOLDERS,
    ...portNames.map((portName) => PORT_PLACEHOLDER_PREFIX + portName),
  ]
  return listPlaceholders(command).filter(
    (placeholder) => !knownPlaceholders.includes(placeholder),
  )
}

/**
 * @param {string} command as the settings write it
 * @param {Record<string, string>} placeholderValues what each placeholder becomes; "" for
 *   one that resolves to nothing (no file changed yet)
 * @returns {{ command: string, emptyPlaceholders: string[] }} the command to run, and the
 *   placeholders of it that resolved to nothing: such a command is skipped, not run
 */
export function fillPlaceholders(command, placeholderValues) {
  return {
    command: command.replaceAll(
      PLACEHOLDER_PATTERN,
      (_, placeholder) => placeholderValues[placeholder],
    ),
    emptyPlaceholders: listPlaceholders(command).filter(
      (placeholder) => placeholderValues[placeholder] === "",
    ),
  }
}

/**
 * Paths as one shell argument each, so that a space or a quote in a name cannot end it.
 * @param {string[]} paths
 */
export const quoteForShell = (paths) =>
  paths.map((each) => `'${each.replaceAll("'", `'\\''`)}'`).join(" ")

const TEST_FILE_NAME = /^(.+)\.(?:test|spec)\.[^.]+$/
// A quoted path relative to the test file, whatever the language: "./cases/login.js" in
// `import("./cases/login.js")`, `require_relative "./cases/login"`, `source "../lib.sh"`.
const RELATIVE_PATH_IN_QUOTES = /["'](\.{1,2}\/[^"'\s]+)["']/g

/** @param {string} filePath */
const removeExtension = (filePath) => filePath.replace(/\.[^./]+$/, "")

/**
 * Whether a test file names one of the files by a relative path, extension aside: a
 * TypeScript test imports "./cases/login.js" for "cases/login.ts".
 * @param {string} testFile
 * @param {string} testFileText
 * @param {Set<string>} importedPathsWithoutExtension
 */
function importsOneOf(testFile, testFileText, importedPathsWithoutExtension) {
  const testFolder = path.posix.dirname(testFile)
  return [...testFileText.matchAll(RELATIVE_PATH_IN_QUOTES)].some((match) =>
    importedPathsWithoutExtension.has(
      removeExtension(path.posix.join(testFolder, match[1])),
    ),
  )
}

/**
 * The test files of the area a leaf touched: the test files it changed, those that sit
 * beside a file it changed and carry its name ("day.test.tsx" beside "day.tsx"), and
 * those that name by a relative path a changed file that is not a test file itself: a
 * helper of several tests, run only through the test files that load it. Only the test
 * files of the changed file's folder and of the folder above it are read.
 * @param {string[]} existingChangedPaths
 * @param {string[]} trackedFiles
 * @param {(trackedFile: string) => string} readTrackedFile
 */
function findTestFilesOfTouchedArea(
  existingChangedPaths,
  trackedFiles,
  readTrackedFile,
) {
  const changedPaths = new Set(existingChangedPaths)
  const changedNamesWithoutExtension = new Set(
    existingChangedPaths.map(removeExtension),
  )
  const changedFilesNotTests = existingChangedPaths.filter(
    (changedPath) => !TEST_FILE_NAME.test(changedPath),
  )
  const foldersOfImportingTests = new Set(
    changedFilesNotTests.flatMap((changedPath) => {
      const folder = path.posix.dirname(changedPath)
      return [folder, path.posix.dirname(folder)]
    }),
  )
  const changedNotTestsWithoutExtension = new Set(
    changedFilesNotTests.map(removeExtension),
  )
  return trackedFiles.filter((trackedFile) => {
    const testedName = trackedFile.match(TEST_FILE_NAME)?.[1]
    if (testedName === undefined) return false
    if (
      changedPaths.has(trackedFile) ||
      changedNamesWithoutExtension.has(testedName)
    )
      return true
    return (
      foldersOfImportingTests.has(path.posix.dirname(trackedFile)) &&
      importsOneOf(
        trackedFile,
        readTrackedFile(trackedFile),
        changedNotTestsWithoutExtension,
      )
    )
  })
}

/**
 * The packages whose check commands prove a leaf's diff, each with the changed files it
 * holds. A changed file belongs to the package whose folder is the deepest one it sits
 * in, and to the leaf's package when it sits in none ("docs/map.md"). The leaf's package
 * comes first, even without a file of its own; another package comes only with a file.
 * @param {import("./gitFacts.mjs").ChangedFile[]} changedFiles the leaf's diff
 * @param {Record<string, { path: string }>} packages "packages" of the settings
 * @param {string} leafPackage the name of the leaf's package
 * @returns {{ packageName: string, changedFiles: import("./gitFacts.mjs").ChangedFile[] }[]}
 */
export function groupChangedFilesByPackage(
  changedFiles,
  packages,
  leafPackage,
) {
  // "services/frontend/" for "services/frontend" as for "./services/frontend/"; "./"
  // for a package that is the whole repo, which holds every file.
  const packageFoldersDeepestFirst = Object.entries(packages)
    .map(
      ([packageName, { path: packagePath }]) =>
        /** @type {const} */ ([
          packageName,
          path.posix.normalize(`${packagePath}/`),
        ]),
    )
    .sort(([, one], [, other]) => other.length - one.length)
  const findPackageOfFile = (/** @type {string} */ filePath) =>
    packageFoldersDeepestFirst.find(
      ([, packageFolder]) =>
        packageFolder === "./" || filePath.startsWith(packageFolder),
    )?.[0] ?? leafPackage
  return [
    leafPackage,
    ...Object.keys(packages).filter(
      (packageName) => packageName !== leafPackage,
    ),
  ]
    .map((packageName) => ({
      packageName,
      changedFiles: changedFiles.filter(
        (changedFile) => findPackageOfFile(changedFile.path) === packageName,
      ),
    }))
    .filter(
      ({ packageName, changedFiles: filesOfPackage }) =>
        packageName === leafPackage || filesOfPackage.length > 0,
    )
}

/**
 * What each placeholder becomes for the commands of one package.
 * @param {object} facts
 * @param {string} facts.mainCheckout
 * @param {string} facts.packageName the package whose commands run
 * @param {import("./gitFacts.mjs").ChangedFile[]} facts.changedFiles the files of the
 *   leaf's diff those commands are run on
 * @param {string[]} facts.trackedFiles every file Git tracks in the worktree
 * @param {(trackedFile: string) => string} facts.readTrackedFile the text of a tracked
 *   file, its path relative to the worktree's root
 * @param {number} facts.slot the slot of the leaf's agent
 * @param {Record<string, number>} facts.firstPorts "agentSlots.ports": the port of slot 0
 * @returns {Record<string, string>} "" for a placeholder that resolves to nothing
 */
export function buildPlaceholderValues({
  mainCheckout,
  packageName,
  changedFiles,
  trackedFiles,
  readTrackedFile,
  slot,
  firstPorts,
}) {
  const existingChangedPaths = changedFiles
    .filter((changedFile) => changedFile.change !== "deleted")
    .map((changedFile) => changedFile.path)
  return {
    mainCheckout: quoteForShell([mainCheckout]),
    package: quoteForShell([packageName]),
    files: quoteForShell(existingChangedPaths),
    testFiles: quoteForShell(
      findTestFilesOfTouchedArea(
        existingChangedPaths,
        trackedFiles,
        readTrackedFile,
      ),
    ),
    slot: String(slot),
    ...Object.fromEntries(
      Object.entries(firstPorts).map(([portName, firstPort]) => [
        PORT_PLACEHOLDER_PREFIX + portName,
        String(firstPort + slot),
      ]),
    ),
  }
}
