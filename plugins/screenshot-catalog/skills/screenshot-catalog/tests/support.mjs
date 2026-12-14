// @ts-check
// What the tests share: a throwaway git repo, a PNG of a given size, and the scripts run as a
// user would run them.
import { execFileSync, spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const scriptsFolder = path.join(import.meta.dirname, "..", "scripts")

/**
 * @param {string} repositoryRoot
 * @param {string[]} gitArguments
 */
export function runGit(repositoryRoot, gitArguments) {
  return execFileSync("git", gitArguments, {
    cwd: repositoryRoot,
    encoding: "utf8",
  }).trim()
}

/**
 * @param {string} repositoryRoot
 * @param {string} file from the repo's root
 * @param {string} content
 */
export function writeRepositoryFile(repositoryRoot, file, content) {
  fs.mkdirSync(path.dirname(path.join(repositoryRoot, file)), {
    recursive: true,
  })
  fs.writeFileSync(path.join(repositoryRoot, file), content)
}

/**
 * @param {string} repositoryRoot
 * @param {string} message
 * @returns {string} the new commit's hash
 */
export function commitEverything(repositoryRoot, message) {
  runGit(repositoryRoot, ["add", "--all"])
  runGit(repositoryRoot, ["commit", "--quiet", "--message", message])
  return runGit(repositoryRoot, ["rev-parse", "HEAD"])
}

/**
 * A repo on branch `main` with one commit: a screen in `src/screen/Screen.tsx`, another in
 * `src/other/Other.tsx`, and a `.gitignore` that ignores the default catalog root.
 * @returns {string} the repo's root
 */
export function makeRepository() {
  const repositoryRoot = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "screenshot-catalog-")),
  )
  runGit(repositoryRoot, ["init", "--quiet", "--initial-branch", "main"])
  runGit(repositoryRoot, ["config", "user.email", "test@example.com"])
  runGit(repositoryRoot, ["config", "user.name", "Test"])
  runGit(repositoryRoot, ["config", "commit.gpgsign", "false"])
  writeRepositoryFile(repositoryRoot, ".gitignore", ".claude/local\n")
  writeRepositoryFile(repositoryRoot, "src/screen/Screen.tsx", "screen v1\n")
  writeRepositoryFile(repositoryRoot, "src/other/Other.tsx", "other v1\n")
  commitEverything(repositoryRoot, "first")
  return repositoryRoot
}

/**
 * @param {string} file
 * @param {number} width
 * @param {number} height
 */
export function writePng(file, width, height) {
  const header = Buffer.alloc(24)
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(header, 0)
  header.writeUInt32BE(13, 8)
  header.write("IHDR", 12, "latin1")
  header.writeUInt32BE(width, 16)
  header.writeUInt32BE(height, 20)
  fs.writeFileSync(file, header)
}

/**
 * @param {"start" | "finish" | "find"} scriptName
 * @param {string} workingFolder
 * @param {string[]} scriptArguments
 * @returns {{ exitCode: number | null, output: string, errors: string }}
 */
export function runScript(scriptName, workingFolder, scriptArguments) {
  const result = spawnSync(
    process.execPath,
    [path.join(scriptsFolder, `${scriptName}.mjs`), ...scriptArguments],
    { cwd: workingFolder, encoding: "utf8" },
  )
  return {
    exitCode: result.status,
    output: result.stdout,
    errors: result.stderr,
  }
}

/**
 * Runs a script without blocking this process, so that a server the test started here (the
 * stand-in for Figma's API) can answer it.
 * @param {"start" | "finish" | "find"} scriptName
 * @param {string} workingFolder
 * @param {string[]} scriptArguments
 * @param {Record<string, string | undefined>} environment added to this process's own
 * @returns {Promise<{ exitCode: number | null, output: string, errors: string }>}
 */
export function runScriptInBackground(
  scriptName,
  workingFolder,
  scriptArguments,
  environment,
) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [path.join(scriptsFolder, `${scriptName}.mjs`), ...scriptArguments],
      { cwd: workingFolder, env: { ...process.env, ...environment } },
    )
    let output = ""
    let errors = ""
    child.stdout.on("data", (chunk) => (output += chunk))
    child.stderr.on("data", (chunk) => (errors += chunk))
    child.on("close", (exitCode) => resolve({ exitCode, output, errors }))
  })
}

/**
 * Opens a capture set of the subject `screen`, drawn from `src/screen`.
 * @param {string} repositoryRoot
 * @param {string[]} [otherArguments] replace the default label and options when given
 * @returns {string} the set's folder
 */
export function startCaptureOfScreen(repositoryRoot, otherArguments) {
  const result = runScript(
    "start",
    repositoryRoot,
    otherArguments ?? [
      "screen",
      "first-look",
      "--about",
      "The screen with its list",
      "--source-kind",
      "storybook",
      "--source-path",
      "src/screen",
    ],
  )
  if (result.exitCode !== 0) throw new Error(result.errors)
  return /** @type {string} */ (result.output.trim().split("\n").at(-1))
}

/**
 * Opens a capture set of the subject `screen`, saves one 800 × 600 image in it and closes it.
 * @param {string} repositoryRoot
 * @param {string[]} [startArguments]
 * @returns {string} the set's folder
 */
export function fileCaptureOfScreen(repositoryRoot, startArguments) {
  const setFolder = startCaptureOfScreen(repositoryRoot, startArguments)
  writePng(path.join(setFolder, "1-list.png"), 800, 600)
  const result = runScript("finish", repositoryRoot, [setFolder])
  if (result.exitCode !== 0) throw new Error(result.errors)
  return setFolder
}
