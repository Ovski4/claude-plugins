// @ts-check
// Processes a test starts itself, to stand for what runs from a leaf's worktree (a
// development server, a watcher), and what the stand-ins for `ps` and `lsof` answer.
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

/**
 * Starts a process that runs until it is killed, at the latest when the test ends.
 * @param {import("node:test").TestContext} testContext
 * @param {object} [options]
 * @param {string} [options.workingDirectory]
 * @param {boolean} [options.ignoresSigterm] whether it goes on after a SIGTERM
 * @param {string[]} [options.commandLineWords] words its command line ends with
 * @returns {Promise<{ pid: number, kill: () => Promise<void> }>} once it runs; `kill`
 *   ends it for good and waits for its end
 */
export async function startProcessOfTest(
  testContext,
  { workingDirectory, ignoresSigterm = false, commandLineWords = [] } = {},
) {
  const startedProcess = spawn(
    process.execPath,
    [
      "-e",
      `${ignoresSigterm ? 'process.on("SIGTERM", () => {});' : ""} setInterval(() => {}, 1000); console.log("runs")`,
      ...commandLineWords,
    ],
    { cwd: workingDirectory, stdio: ["ignore", "pipe", "ignore"] },
  )
  const ended = new Promise((resolve) => startedProcess.once("exit", resolve))
  const kill = async () => {
    startedProcess.kill("SIGKILL")
    await ended
  }
  testContext.after(kill)
  await new Promise((resolve) => startedProcess.stdout.once("data", resolve))
  return { pid: /** @type {number} */ (startedProcess.pid), kill }
}

/**
 * Writes the processes `ps` and `lsof` list from now on, for the commands of a repo.
 * @param {import("./temporaryRepo.mjs").TemporaryRepo} repo
 * @param {object} answers
 * @param {{ pid: number | "pr-tree", parentPid?: number | "pr-tree", startedAt?: string, command: string, workingDirectory?: string | null }[]} [answers.processes]
 *   `pid`: of a process the test started, or "pr-tree" for the command that asks;
 *   `workingDirectory`: null for one `lsof` does not tell
 * @param {string | null} [answers.failure] what `ps` and `lsof` fail with; null when
 *   they answer
 */
export function writeProcessList(repo, { processes = [], failure = null }) {
  fs.writeFileSync(
    path.join(repo.processListFolder, "processes.json"),
    JSON.stringify(
      processes.map((each) => ({
        parentPid: 1,
        startedAt: "Mon Dec  7 16:53:32 2026",
        workingDirectory: "/",
        ...each,
      })),
    ),
  )
  const failureFile = path.join(repo.processListFolder, "failure.txt")
  if (failure === null) fs.rmSync(failureFile, { force: true })
  else fs.writeFileSync(failureFile, failure)
}
