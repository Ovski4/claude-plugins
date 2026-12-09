// @ts-check
// A Git repository built in a temporary folder, for the tests that run pr-tree as a real
// process. Git ignores the developer's own configuration there, so that a signing key or
// a commit template of the machine changes nothing.
import { execFileSync, spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { LOCAL_FOLDER } from "../../scripts/lib/settings.mjs"

const PR_TREE_COMMAND = fileURLToPath(
  new URL("../../bin/pr-tree.mjs", import.meta.url),
)
// A stand-in for GitHub's command, first on the PATH of every command the tests run: no
// test reaches the network. It answers from the files of `githubAnswersFolder`.
const FAKE_GH_FOLDER = fileURLToPath(new URL("./fakeGh", import.meta.url))
// Stand-ins for `ps` and `lsof`, on the PATH as the one for GitHub's command is: no
// test reads the processes of the machine. They answer from the files of
// `processListFolder`.
const FAKE_PROCESS_LIST_FOLDER = fileURLToPath(
  new URL("./fakeProcessList", import.meta.url),
)

/** A time as the scripts write it: ISO 8601 in UTC. */
export const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/

/**
 * @typedef {object} TemporaryRepo
 * @property {string} root the main checkout
 * @property {string} homeFolder what the commands take for the developer's home folder
 * @property {string} githubAnswersFolder where a test writes what GitHub answers:
 *   pullRequests.json, activity.json, failure.txt (see tests/support/fakeGh/gh); empty,
 *   GitHub has no pull request. The calls made are listed in its calls.log
 * @property {string} processListFolder where a test writes the processes that run on
 *   the machine: processes.json, failure.txt (see
 *   tests/support/fakeProcessList/fakeProcessList.mjs); empty, none runs
 * @property {NodeJS.ProcessEnv} environment what the commands run with
 * @property {(folder: string, ...gitArguments: string[]) => string} git runs Git in a
 *   folder given from the root ("" for the root itself) or as an absolute path
 * @property {(file: string, content: string | object) => void} write writes a file given
 *   from the root or as an absolute path; an object is written as JSON
 * @property {(folder: string, message: string) => string} commitAll commits every change
 *   of a checkout and returns the commit's hash
 * @property {(folder: string, ...words: string[]) => { exitCode: number | null, output: string, errorOutput: string }} runPrTree
 *   runs the pr-tree command from a folder
 * @property {(folder: string, ...words: string[]) => Promise<{ exitCode: number | null, output: string, errorOutput: string }>} startPrTree
 *   starts the pr-tree command from a folder and gives its outcome once it ended: for a
 *   command that waits while the test changes the repo. Killed when the test ends, so
 *   that a test failing before it ended leaves no command running
 */

/**
 * @param {import("node:test").TestContext} testContext the repo is deleted when the test ends
 * @returns {TemporaryRepo}
 */
export function createTemporaryRepo(testContext) {
  const temporaryFolder = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-test-")),
  )
  testContext.after(() =>
    fs.rmSync(temporaryFolder, { recursive: true, force: true }),
  )
  const root = path.join(temporaryFolder, "repo")
  const homeFolder = path.join(temporaryFolder, "home")
  const githubAnswersFolder = path.join(temporaryFolder, "github")
  fs.mkdirSync(root)
  fs.mkdirSync(homeFolder)
  fs.mkdirSync(githubAnswersFolder)
  const processListFolder = path.join(temporaryFolder, "processes")
  fs.mkdirSync(processListFolder)
  const environment = {
    ...process.env,
    HOME: homeFolder,
    PATH: [FAKE_GH_FOLDER, FAKE_PROCESS_LIST_FOLDER, process.env.PATH].join(
      path.delimiter,
    ),
    PR_TREE_FAKE_GH: githubAnswersFolder,
    PR_TREE_FAKE_PROCESS_LIST: processListFolder,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_AUTHOR_NAME: "Test Developer",
    GIT_AUTHOR_EMAIL: "dev@example.com",
    GIT_COMMITTER_NAME: "Test Developer",
    GIT_COMMITTER_EMAIL: "dev@example.com",
  }
  /** @type {TemporaryRepo["git"]} */
  const git = (folder, ...gitArguments) =>
    execFileSync("git", gitArguments, {
      cwd: path.resolve(root, folder),
      env: environment,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim()
  /** @type {TemporaryRepo["write"]} */
  const write = (file, content) => {
    const absoluteFile = path.resolve(root, file)
    fs.mkdirSync(path.dirname(absoluteFile), { recursive: true })
    fs.writeFileSync(
      absoluteFile,
      typeof content === "string" ? content : JSON.stringify(content, null, 2),
    )
  }
  git("", "init", "--quiet", "--initial-branch=main")
  // What a setup or a check command writes, as a build would: never committed.
  write(".gitignore", `${LOCAL_FOLDER}/\n*.log\n`)
  return {
    root,
    homeFolder,
    githubAnswersFolder,
    processListFolder,
    environment,
    git,
    write,
    commitAll(folder, message) {
      git(folder, "add", "--all")
      git(folder, "commit", "--quiet", "--message", message)
      return git(folder, "rev-parse", "HEAD")
    },
    runPrTree(folder, ...words) {
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [PR_TREE_COMMAND, ...words],
        { cwd: path.resolve(root, folder), env: environment, encoding: "utf8" },
      )
      return { exitCode: status, output: stdout, errorOutput: stderr }
    },
    startPrTree(folder, ...words) {
      const command = spawn(process.execPath, [PR_TREE_COMMAND, ...words], {
        cwd: path.resolve(root, folder),
        env: environment,
      })
      testContext.after(() => command.kill())
      let output = ""
      let errorOutput = ""
      command.stdout.on("data", (text) => (output += text))
      command.stderr.on("data", (text) => (errorOutput += text))
      return new Promise((resolve) =>
        command.on("close", (exitCode) =>
          resolve({ exitCode, output, errorOutput }),
        ),
      )
    },
  }
}
