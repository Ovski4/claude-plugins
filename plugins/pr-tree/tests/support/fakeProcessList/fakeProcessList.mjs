// @ts-check
// A stand-in for the `ps` and `lsof` commands in the tests, started by the scripts `ps`
// and `lsof` beside this file: it answers from the files of the folder named by
// PR_TREE_FAKE_PROCESS_LIST, so that no test reads the processes of the machine.
// - processes.json: the processes that run, each `{ pid, parentPid, startedAt, command,
//   workingDirectory }`; without the file, none runs. A `pid` or `parentPid` of
//   "pr-tree" stands for the command that asks. A process that ended since is left out,
//   so the pids are those of processes the test started itself;
// - failure.txt: when it exists, every call fails with its text.
import fs from "node:fs"
import path from "node:path"

const answersFolder = process.env.PR_TREE_FAKE_PROCESS_LIST ?? ""
const [commandStoodInFor] = process.argv.slice(2)
/** @param {string} file */
const locate = (file) => path.join(answersFolder, file)

if (fs.existsSync(locate("failure.txt"))) {
  process.stderr.write(fs.readFileSync(locate("failure.txt"), "utf8"))
  process.exit(1)
}

/** @param {number} pid */
function isRunning(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
/** @param {number | "pr-tree"} pid */
const resolvePid = (pid) => (pid === "pr-tree" ? process.ppid : pid)

/** @type {{ pid: number, parentPid: number, startedAt: string, command: string, workingDirectory: string | null }[]} */
const processes = (
  fs.existsSync(locate("processes.json"))
    ? JSON.parse(fs.readFileSync(locate("processes.json"), "utf8"))
    : []
)
  .map((/** @type {any} */ each) => ({
    ...each,
    pid: resolvePid(each.pid),
    parentPid: resolvePid(each.parentPid),
  }))
  .filter((/** @type {{ pid: number }} */ { pid }) => isRunning(pid))

process.stdout.write(
  processes
    .map(({ pid, parentPid, startedAt, command, workingDirectory }) =>
      commandStoodInFor === "ps"
        ? `${String(pid).padStart(5)} ${String(parentPid).padStart(5)} ${startedAt} ${command}\n`
        : workingDirectory === null
          ? ""
          : `p${pid}\nfcwd\nn${workingDirectory}\n`,
    )
    .join(""),
)
