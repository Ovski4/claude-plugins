// @ts-check
// pr-tree cleanup run as a process on a story taken to its agent's report: what it
// refuses, what it removes from the clone, and what the orchestrator's queue says of it.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { spawnSync } from "node:child_process"
import { writeGithubAnswers } from "./support/githubFixtures.mjs"
import {
  LEAF_BRANCH,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"
import {
  startProcessOfTest,
  writeProcessList,
} from "./support/processFixtures.mjs"
import {
  ProcessListFailure,
  readProcessesOrFail,
} from "../scripts/lib/processesOfFolder.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"

/**
 * A repo whose leaf 4.2 is merged, its worktree and its branch still in the clone.
 * @param {import("node:test").TestContext} testContext
 */
function createRepoWithMergedLeafToCleanUp(testContext) {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  openPullRequestAndReport()
  openPullRequestOfLaunchedLeaf(repo, {
    state: "MERGED",
    mergedAt: "2026-11-27T09:30:00Z",
  })
  const worktree = fs.realpathSync(
    path.join(path.dirname(repo.root), "NC-1499-day-timeline"),
  )
  return {
    repo,
    worktree,
    /**
     * @param {string[]} words what follows "pr-tree cleanup"
     * @returns {Promise<string>} the exit code, then what the command printed, the
     *   worktree's path shortened. The test goes on meanwhile: it learns the end of
     *   the processes it started
     */
    cleanup: async (...words) => {
      const { exitCode, output, errorOutput } = await repo.startPrTree(
        "",
        "cleanup",
        ...words,
      )
      return `${exitCode} ${output}${errorOutput}`.replaceAll(
        worktree,
        "<worktree>",
      )
    },
  }
}

test("cleanup refuses a leaf that is not merged or whose worktree holds work, then removes its worktree and its branch", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const worktree = fs.realpathSync(
    path.join(path.dirname(repo.root), "NC-1499-day-timeline"),
  )
  /**
   * @param {string} folder where the command is run from
   * @param {string[]} words what follows "pr-tree cleanup"
   */
  const cleanupFrom = (folder, ...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      folder,
      "cleanup",
      ...words,
    )
    return `${exitCode} ${output}${errorOutput}`.replaceAll(
      worktree,
      "<worktree>",
    )
  }
  /** @returns {string[]} the types of the orchestrator's queue */
  const listQueueTypes = () =>
    JSON.parse(
      repo.runPrTree("", "status", "NC-1499", "--json").output,
    ).orchestratorQueue.map((/** @type {{ type: string }} */ item) => item.type)
  const hasBranch = () =>
    repo.git("", "branch", "--list", LEAF_BRANCH).includes(LEAF_BRANCH)
  const REFUSED = "2 The leaf 4.2 of NC-1499 cannot be cleaned up now:\n"

  assert.equal(
    cleanupFrom("", "4.1"),
    "2 The leaf 4.1 of NC-1499 cannot be cleaned up now:\n- it was never launched\n",
  )
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its branch has no pull request\n`,
  )
  openPullRequestAndReport()
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its pull request #2105 is not merged\n`,
  )
  writeGithubAnswers(repo, { failure: "gh: not logged in" })
  assert.equal(
    cleanupFrom("", "4.2"),
    "2 GitHub could not be read, so nothing says the leaf's pull request is merged: gh: not logged in. Run the command again.\n",
  )

  openPullRequestOfLaunchedLeaf(repo, {
    state: "MERGED",
    mergedAt: "2026-11-27T09:30:00Z",
  })
  const trackedFile = path.join(
    worktree,
    "services/frontend/src/dayTimeline.tsx",
  )
  const committedText = fs.readFileSync(trackedFile, "utf8")
  fs.writeFileSync(trackedFile, "export const hours = 6\n")
  fs.writeFileSync(path.join(worktree, "notes.md"), "to keep\n")
  assert.equal(
    cleanupFrom(worktree, "4.2"),
    `${REFUSED}- its worktree <worktree> holds changes that are not committed\n- its worktree <worktree> holds files Git does not track: notes.md\n- the command is run from the worktree to remove: run it from the main checkout\n`,
  )
  fs.writeFileSync(trackedFile, committedText)
  fs.rmSync(path.join(worktree, "notes.md"))

  // A commit the merged pull request does not hold, and the branch checked out in the
  // main checkout.
  const mergedHead = repo.git("", "rev-parse", LEAF_BRANCH)
  fs.writeFileSync(trackedFile, "export const hours = 8\n")
  const laterHead = repo.commitAll(worktree, "fix: after the merge")
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its branch ${LEAF_BRANCH} is at ${laterHead}, which the merged pull request #2105 (at ${mergedHead}) does not hold: push or drop these commits first\n`,
  )
  repo.git(worktree, "reset", "--quiet", "--hard", mergedHead)
  repo.git(worktree, "checkout", "--quiet", "--detach")
  repo.git("", "checkout", "--quiet", LEAF_BRANCH)
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its branch ${LEAF_BRANCH} is checked out in the main checkout: check out another branch there\n`,
  )
  repo.git("", "checkout", "--quiet", "main")
  repo.git(worktree, "checkout", "--quiet", LEAF_BRANCH)

  assert.equal(listQueueTypes().includes("cleanup"), true)
  assert.equal(
    cleanupFrom("", "4.2"),
    `0 Removed from this clone, for the leaf 4.2: the worktree <worktree> and the branch ${LEAF_BRANCH}. Its folder in the plan is kept.\nRemoved with the worktree, ignored by Git: setup.log.\n`,
  )
  assert.deepEqual(
    [
      fs.existsSync(worktree),
      hasBranch(),
      listQueueTypes().includes("cleanup"),
    ],
    [false, false, false],
  )
  assert.equal(
    cleanupFrom("", "4.2"),
    "0 Nothing to clean up: this clone has neither the worktree nor the branch of the leaf 4.2.\n",
  )

  // What a clean-up done half by hand leaves: the branch alone, then the worktree alone.
  repo.git("", "branch", LEAF_BRANCH, "main")
  assert.equal(
    cleanupFrom("", "4.2"),
    `0 Removed from this clone, for the leaf 4.2: the branch ${LEAF_BRANCH}. Its folder in the plan is kept.\n`,
  )
  repo.git("", "worktree", "add", "--quiet", "--detach", worktree, "main")
  assert.equal(
    cleanupFrom("", "4.2"),
    "0 Removed from this clone, for the leaf 4.2: the worktree <worktree>. Its folder in the plan is kept.\n",
  )
  assert.deepEqual([fs.existsSync(worktree), hasBranch()], [false, false])
})

test("cleanup leaves alone a worktree that processes run from, and ends them only when asked", async (testContext) => {
  const { repo, worktree, cleanup } =
    createRepoWithMergedLeafToCleanUp(testContext)
  const storybook = await startProcessOfTest(testContext)
  const stubbornWatcher = await startProcessOfTest(testContext, {
    ignoresSigterm: true,
  })
  const serverOfAnotherWorktree = await startProcessOfTest(testContext)
  const longCommand = `node ${worktree}/node_modules/.bin/turbo dev ${"--filter=frontend ".repeat(10)}`
  const processes = [
    // The command itself and what ran it never count, wherever they run from.
    {
      pid: /** @type {const} */ ("pr-tree"),
      parentPid: process.pid,
      command: "node pr-tree cleanup 4.2",
      workingDirectory: worktree,
    },
    {
      pid: process.pid,
      command: `node --test ${worktree}/tests`,
      workingDirectory: null,
    },
    {
      pid: storybook.pid,
      command: "node storybook dev -p 6116",
      workingDirectory: `${worktree}/services/frontend`,
    },
    { pid: stubbornWatcher.pid, command: longCommand },
    {
      pid: serverOfAnotherWorktree.pid,
      command: `node ${worktree}-2/server.js`,
      workingDirectory: `${worktree}-2`,
    },
  ]
  writeProcessList(repo, { processes })
  const STARTED = "started Mon Dec 7 16:53:32 2026"
  const describedWatcher =
    `pid ${stubbornWatcher.pid}, ${STARTED}: ${longCommand.slice(0, 160)}…`.replaceAll(
      worktree,
      "<worktree>",
    )
  assert.equal(
    await cleanup("4.2"),
    `2 The leaf 4.2 of NC-1499 cannot be cleaned up now:
- 2 process(es) run from <worktree>, and whether to stop them is the developer's call: once they agree, stop them, or run the command again with --stop-processes, which ends them (SIGTERM) before removing
    pid ${storybook.pid}, ${STARTED}: node storybook dev -p 6116
    ${describedWatcher}
`,
  )

  writeProcessList(repo, { processes, failure: "ps: not permitted\n" })
  assert.equal(
    await cleanup("4.2", "--stop-processes"),
    "2 The processes of this machine could not be listed, so nothing says that none runs from <worktree>: nothing is removed. lsof: ps: not permitted\n",
  )

  writeProcessList(repo, { processes })
  assert.equal(
    await cleanup("4.2", "--stop-processes"),
    `2 The leaf 4.2 of NC-1499 cannot be cleaned up now:
- 1 process(es) still run from <worktree> after SIGTERM, so nothing is removed: stop them by hand
    ${describedWatcher}
`,
  )
  assert.equal(fs.existsSync(worktree), true)

  await stubbornWatcher.kill()
  const storybookStartedAgain = await startProcessOfTest(testContext)
  writeProcessList(repo, {
    processes: [
      {
        pid: storybookStartedAgain.pid,
        command: "node storybook dev -p 6116",
        workingDirectory: worktree,
      },
    ],
  })
  assert.equal(
    await cleanup("4.2", "--stop-processes"),
    `0 Removed from this clone, for the leaf 4.2: the worktree <worktree> and the branch ${LEAF_BRANCH}. Its folder in the plan is kept.
Ended before, with SIGTERM: pid ${storybookStartedAgain.pid}.
Removed with the worktree, ignored by Git: setup.log.
`,
  )
  assert.equal(fs.existsSync(worktree), false)
})

test("cleanup removes the folder that came back where a worktree was removed, unless a process runs from it", async (testContext) => {
  const { repo, worktree, cleanup } =
    createRepoWithMergedLeafToCleanUp(testContext)
  assert.match(await cleanup("4.2"), /^0 Removed from this clone/)
  const REFUSED = "2 The leaf 4.2 of NC-1499 cannot be cleaned up now:\n"

  // What a tool still pointed at the worktree writes after its removal.
  repo.write(path.join(worktree, ".turbo/preferences/tui.json"), "{}")
  repo.write(path.join(worktree, "dev.log"), "ready\n")
  const turbo = await startProcessOfTest(testContext)
  writeProcessList(repo, {
    processes: [
      { pid: turbo.pid, command: "turbo dev", workingDirectory: worktree },
    ],
  })
  assert.match(
    await cleanup("4.2"),
    new RegExp(
      `^${REFUSED}- 1 process\\(es\\) run from <worktree>, .*\n    pid ${turbo.pid}, .*: turbo dev\n$`,
    ),
  )
  writeProcessList(repo, {})
  assert.equal(
    await cleanup("4.2"),
    "0 Removed from this clone, for the leaf 4.2: the folder <worktree>. Its folder in the plan is kept.\nThe folder <worktree> was no worktree any more: Git had removed it, and something wrote there since. It held: .turbo, dev.log.\n",
  )
  assert.equal(fs.existsSync(worktree), false)

  fs.mkdirSync(worktree)
  assert.match(await cleanup("4.2"), /It held: nothing\.\n$/)

  // A checkout Git cannot read may hold work: it is not taken for such a folder.
  repo.write(path.join(worktree, ".git"), "gitdir: /nowhere\n")
  assert.equal(
    await cleanup("4.2"),
    `${REFUSED}- its folder <worktree> holds a .git that Git does not read as a worktree: look at what it holds, then remove it by hand\n`,
  )
})

test("cleanup finds with the machine's own ps and lsof the processes started in a worktree, and ends them", async (testContext) => {
  if (spawnSync("lsof", ["-v"]).error)
    return testContext.skip("this machine has no lsof")
  const { repo, worktree, cleanup } =
    createRepoWithMergedLeafToCleanUp(testContext)
  repo.environment.PATH = /** @type {string} */ (repo.environment.PATH)
    .split(path.delimiter)
    .filter((folder) => path.basename(folder) !== "fakeProcessList")
    .join(path.delimiter)
  const startedInWorktree = await startProcessOfTest(testContext, {
    workingDirectory: worktree,
  })
  const namingWorktree = await startProcessOfTest(testContext, {
    commandLineWords: [path.join(worktree, "services")],
  })
  const refusal = await cleanup("4.2")
  assert.match(refusal, /^2 .*\n- 2 process\(es\) run from <worktree>, /)
  for (const { pid } of [startedInWorktree, namingWorktree])
    assert.match(
      refusal,
      new RegExp(
        `\n    pid ${pid}, started \\w{3} \\w{3} \\d+ \\d\\d:\\d\\d:\\d\\d \\d{4}: .*setInterval`,
      ),
    )
  assert.match(
    await cleanup("4.2", "--stop-processes"),
    /^0 Removed from this clone, for the leaf 4\.2: the worktree <worktree> and the branch .*\nEnded before, with SIGTERM: pid \d+, pid \d+\.\n/,
  )
})

test("a command that needs the processes of a folder stops on a list that fails with its reason, and on a mistake of the code with the mistake", () => {
  /** @param {Error} failure what listing the processes throws */
  const read = (failure) => () =>
    readProcessesOrFail("/repo/worktree", () => {
      throw failure
    })
  assert.throws(read(new ProcessListFailure("lsof: spawnSync lsof ENOENT")), {
    message:
      "The processes of this machine could not be listed, so nothing says that none runs from /repo/worktree: nothing is removed. lsof: spawnSync lsof ENOENT",
    exitCode: 2,
  })
  assert.throws(read(new TypeError("a mistake of the code")), TypeError)
})
