// @ts-check
// pr-tree wait run as a process, and the remote read again with each poll of GitHub.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"

test("wait ends on a timeout while nothing new waits, and as soon as the queue gains an item", async (testContext) => {
  const { repo } = createRepoWithLeafReadyForItsPullRequest(testContext)
  /** @param {string[]} words what follows "pr-tree wait NC-1499" */
  const wait = (...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      "",
      "wait",
      "NC-1499",
      ...words,
    )
    return `${exitCode} ${output}${errorOutput}`
  }
  assert.deepEqual(
    [wait("--timeout", "soon"), wait("--poll", "0"), wait("--poll", " ")],
    [
      '2 --timeout takes a number of seconds from 0 to 86400: "soon" is none.\n',
      '2 --poll takes a number of seconds from 0.1 to 86400: "0" is none.\n',
      '2 --poll takes a number of seconds from 0.1 to 86400: " " is none.\n',
    ],
  )
  // A wave to offer waits for the developer: it does not end the wait.
  assert.match(
    repo.runPrTree("", "next", "NC-1499").output,
    /\n1\. offer-wave: /,
  )
  assert.equal(
    wait("--timeout", "0.3", "--poll", "0.1"),
    "0 Nothing new waits for the orchestrator on NC-1499 after 0.3 seconds. Run pr-tree wait NC-1499 again.\n",
  )

  const waiting = repo.startPrTree(
    "",
    "wait",
    "NC-1499",
    "--timeout",
    "30",
    "--poll",
    "0.1",
  )
  const added = repo.runPrTree(
    "",
    "inbox",
    "add",
    "NC-1499",
    "--type",
    "plan-correction",
    "--words",
    "Split the leaf 4.1.",
  )
  assert.equal(added.exitCode, 0, added.errorOutput)
  const { exitCode, output } = await waiting
  assert.equal(exitCode, 0)
  assert.match(
    output,
    /^What waits for the orchestrator on NC-1499, in the order to do it:\n1\. apply-correction: the developer corrects the plan: « Split the leaf 4\.1\. »\n.*\n2\. offer-wave: /,
  )
})

test("a reading of the state that asks GitHub reads the remote again", (testContext) => {
  const { repo } = createRepoWithLeafReadyForItsPullRequest(testContext)
  const remote = path.join(path.dirname(repo.root), "remote.git")
  repo.git("", "clone", "--quiet", "--bare", repo.root, remote)
  repo.git("", "remote", "add", "origin", remote)
  // A branch pushed from another clone.
  repo.git(remote, "branch", "NC-1521-from-elsewhere", "main")
  const hasFetchedBranch = () =>
    repo
      .git("", "branch", "--remotes", "--list", "origin/NC-1521-from-elsewhere")
      .includes("NC-1521-from-elsewhere")
  assert.equal(hasFetchedBranch(), false)
  assert.equal(repo.runPrTree("", "status", "NC-1499").exitCode, 0)
  assert.equal(hasFetchedBranch(), true)
})
