// @ts-check
// The processes of this machine that run from a folder: a development server started in
// a worktree, a watcher, a shell left open there. The only module that runs `ps` and
// `lsof`, and that ends a process.
import { spawnSync } from "node:child_process"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import fs from "node:fs"
import path from "node:path"

// The command lines of every process of a machine pass Node's default of 1 MB.
const LARGEST_LISTING_OUTPUT_BYTES = 64 * 1024 * 1024
// How long the processes sent SIGTERM are given to end before they count as survivors.
const LONGEST_WAIT_FOR_PROCESSES_TO_END_MS = 3000
const PAUSE_BETWEEN_LISTINGS_MS = 150
const LONGEST_COMMAND_SHOWN = 160

/**
 * @typedef {object} RunningProcess
 * @property {number} pid
 * @property {number} parentPid
 * @property {string} startedAt as `ps` writes it: "Mon Dec  7 16:53:32 2026"
 * @property {string} command its whole command line
 * @property {string | null} workingDirectory null when `lsof` does not tell it: a
 *   process of another account
 */

/** `ps` or `lsof` could not be run, or failed: nothing is known of the processes. */
export class ProcessListFailure extends Error {}

/**
 * @param {string} command "ps"
 * @param {string[]} commandArguments
 * @returns {string} what it printed
 * @throws {ProcessListFailure}
 */
function runListingCommand(command, commandArguments) {
  const { status, error, stdout, stderr } = spawnSync(
    command,
    commandArguments,
    {
      encoding: "utf8",
      maxBuffer: LARGEST_LISTING_OUTPUT_BYTES,
      // The start time is printed in English whatever the developer's language.
      env: { ...process.env, LC_ALL: "C" },
    },
  )
  if (status !== 0)
    throw new ProcessListFailure(
      `${command}: ${error?.message ?? stderr.trim()}`,
    )
  return stdout
}

/**
 * @returns {RunningProcess[]} every process of the machine, on macOS and Linux
 * @throws {ProcessListFailure}
 */
function listProcesses() {
  /** @type {Map<number, string>} */
  const workingDirectoryOfPid = new Map()
  let pidBeingRead = 0
  // `lsof -F` prints one field per line: "p<pid>", then "n<its working directory>".
  for (const line of runListingCommand("lsof", [
    "-a",
    "-d",
    "cwd",
    "-Fn",
  ]).split("\n")) {
    if (line.startsWith("p")) pidBeingRead = Number(line.slice(1))
    if (line.startsWith("n"))
      workingDirectoryOfPid.set(pidBeingRead, line.slice(1))
  }
  return runListingCommand("ps", ["-axo", "pid=,ppid=,lstart=,command="])
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+(?:\s+\S+){4})\s+(.*)$/.exec(line))
    .flatMap((fields) => {
      if (!fields) return []
      const [, pid, parentPid, startedAt, command] = fields
      return [
        {
          pid: Number(pid),
          parentPid: Number(parentPid),
          startedAt: startedAt.replaceAll(/\s+/g, " "),
          command,
          workingDirectory: workingDirectoryOfPid.get(Number(pid)) ?? null,
        },
      ]
    })
}

/**
 * @param {RunningProcess[]} processes
 * @returns {Set<number>} this process, its parent, and so on up: the command that
 *   asks, the shell and the tool that ran it
 */
function findOwnProcessAndItsParents(processes) {
  const parentOfPid = new Map(
    processes.map(({ pid, parentPid }) => [pid, parentPid]),
  )
  /** @type {Set<number>} */
  const ownPids = new Set()
  for (
    let pid = /** @type {number | undefined} */ (process.pid);
    pid !== undefined && !ownPids.has(pid);
    pid = parentOfPid.get(pid)
  )
    ownPids.add(pid)
  return ownPids
}

/**
 * The processes whose working directory is the folder or inside it, or whose command
 * line names the folder or a path inside it. The process that asks and its parents
 * never count.
 * @param {string} folder an absolute path that exists
 * @returns {RunningProcess[]}
 * @throws {ProcessListFailure}
 */
export function listProcessesRunningFrom(folder) {
  // A process may name the folder through a link: on macOS /tmp is /private/tmp.
  const namesOfFolder = [...new Set([folder, fs.realpathSync(folder)])]
  /** @param {string} text a path, or a command line that may hold one */
  const namesFolderOrInside = (text) =>
    namesOfFolder.some((name) =>
      text
        .split(name)
        .slice(1)
        // "<folder>-2" is another folder, "<folder>/src" and "<folder>" are not.
        .some((whatFollows) => !/^[\w.-]/.test(whatFollows)),
    )
  const processes = listProcesses()
  const ownPids = findOwnProcessAndItsParents(processes)
  return processes.filter(
    ({ pid, command, workingDirectory }) =>
      !ownPids.has(pid) &&
      (namesFolderOrInside(command) ||
        namesOfFolder.some(
          (name) =>
            workingDirectory === name ||
            workingDirectory?.startsWith(`${name}${path.sep}`),
        )),
  )
}

/**
 * @param {RunningProcess} runningProcess
 * @returns {string} "pid 4242, started Mon Dec 7 16:53:32 2026: node …/storybook dev"
 */
export const describeProcess = ({ pid, startedAt, command }) =>
  `pid ${pid}, started ${startedAt}: ${
    command.length > LONGEST_COMMAND_SHOWN
      ? `${command.slice(0, LONGEST_COMMAND_SHOWN)}…`
      : command
  }`

/**
 * Asks the processes that run from a folder to end (SIGTERM), and waits a few seconds
 * for them to.
 * @param {string} folder an absolute path that exists
 * @param {RunningProcess[]} processes those listed as running from it
 * @returns {Promise<RunningProcess[]>} what runs from the folder after that: the
 *   processes that did not end, and the ones started meanwhile
 * @throws {ProcessListFailure}
 */
export async function stopProcessesRunningFrom(folder, processes) {
  for (const { pid } of processes)
    try {
      process.kill(pid, "SIGTERM")
    } catch {
      // It ended by itself, or is not this account's: the next listing tells.
    }
  const giveUpAt = Date.now() + LONGEST_WAIT_FOR_PROCESSES_TO_END_MS
  let stillRunning = listProcessesRunningFrom(folder)
  while (stillRunning.length > 0 && Date.now() < giveUpAt) {
    await new Promise((resolve) =>
      setTimeout(resolve, PAUSE_BETWEEN_LISTINGS_MS),
    )
    stillRunning = listProcessesRunningFrom(folder)
  }
  return stillRunning
}

/**
 * What is read of the processes of a folder, for a command that removes nothing from
 * the folder while it does not know them.
 * @template Answer
 * @param {string} folder
 * @param {() => Answer} readProcesses lists them, or stops them
 * @returns {Answer}
 * @throws {CommandFailure} when the processes of the machine cannot be listed
 */
export function readProcessesOrFail(folder, readProcesses) {
  try {
    return readProcesses()
  } catch (error) {
    // A mistake of the code is not `ps` failing: it is not answered with "nothing is
    // removed".
    if (!(error instanceof ProcessListFailure)) throw error
    throw new CommandFailure(
      `The processes of this machine could not be listed, so nothing says that none runs from ${folder}: nothing is removed. ${error.message}`,
      EXIT_CODE_NOT_USABLE,
    )
  }
}
