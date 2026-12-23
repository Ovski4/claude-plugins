// @ts-check
// `pr-tree serve` run as a real process: it prints the address to open, tells a second
// `serve` where it runs, and keeps its token for its next start.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"
import { startServerOfRepo } from "./support/runningServer.mjs"

const PR_TREE_COMMAND = fileURLToPath(
  new URL("../bin/pr-tree.mjs", import.meta.url),
)

/**
 * Starts `pr-tree serve` and waits for the address it prints.
 * @param {import("./support/temporaryRepo.mjs").TemporaryRepo} repo
 * @param {string[]} words what follows "serve"
 */
async function startServeCommand(repo, ...words) {
  const serveProcess = spawn(
    process.execPath,
    [PR_TREE_COMMAND, "serve", ...words],
    {
      cwd: repo.root,
      env: repo.environment,
      stdio: ["ignore", "pipe", "inherit"],
    },
  )
  let output = ""
  const exited = new Promise((resolve) => serveProcess.once("exit", resolve))
  await new Promise((resolve) =>
    serveProcess.stdout.on("data", (chunk) => {
      output += chunk
      if (output.includes("Ctrl+C")) resolve(undefined)
    }),
  )
  return {
    output,
    pageUrl: /** @type {string} */ (/http:\S+/.exec(output)?.[0]),
    /** @param {NodeJS.Signals} signal */
    async stop(signal) {
      serveProcess.kill(signal)
      return exited
    },
  }
}

test("serve prints the address of the page, tells a second serve where it runs, and keeps its token until a new one is asked for", async (testContext) => {
  const { repo, runPlan } = createRepoWithFilledPlan(testContext)
  runPlan("render", "NC-1499")
  const serverFile = path.join(repo.root, ".pr-tree/local/server.json")
  // What a server that was killed left behind: another program has its port since,
  // which does not answer to its token.
  const otherProgram = await startServerOfRepo(testContext, repo)
  repo.write(serverFile, {
    port: otherProgram.port,
    pid: process.pid,
    token: "old",
    startedAt: "",
  })

  const serve = await startServeCommand(repo, "--port", "0")
  testContext.after(() => serve.stop("SIGKILL"))
  const { port, pid, token, startedAt } = JSON.parse(
    fs.readFileSync(serverFile, "utf8"),
  )
  assert.equal(
    serve.output,
    `The server of this clone runs. Open http://127.0.0.1:${port}/?t=${token}\nIt answers on this machine only, and reads: it changes nothing. Stop it with Ctrl+C.\n`,
  )
  assert.match(startedAt, /^\d{4}-\d\d-\d\dT/)
  // The file holds the token: only the developer's account reads it.
  assert.equal(fs.statSync(serverFile).mode & 0o777, 0o600)
  const page = await fetch(serve.pageUrl)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /"story":\{"key":"NC-1499"/)

  assert.deepEqual(repo.runPrTree("", "serve"), {
    exitCode: 0,
    output: `The server of this clone already runs (process ${pid}). Open ${serve.pageUrl}\n`,
    errorOutput: "",
  })

  assert.deepEqual(repo.runPrTree("", "serve", "--new-token"), {
    exitCode: 2,
    output: "",
    errorOutput: `The server of this clone already runs (process ${pid}), and keeps its token while it does: stop it, then run pr-tree serve --new-token.\n`,
  })

  assert.equal(await serve.stop("SIGTERM"), 0)
  /** @returns {string} the token of the server.json a stopped server leaves */
  const readKeptToken = () =>
    JSON.parse(fs.readFileSync(serverFile, "utf8")).token
  assert.equal(readKeptToken(), token)

  // Started again, the server answers at the address the developer kept, whatever
  // its port: only the token is checked here, the port being any free one.
  const startedAgain = await startServeCommand(repo, "--port", "0")
  testContext.after(() => startedAgain.stop("SIGKILL"))
  assert.equal(new URL(startedAgain.pageUrl).searchParams.get("t"), token)
  assert.equal(fs.statSync(serverFile).mode & 0o777, 0o600)
  assert.equal(await startedAgain.stop("SIGTERM"), 0)

  const withNewToken = await startServeCommand(
    repo,
    "--port",
    "0",
    "--new-token",
  )
  testContext.after(() => withNewToken.stop("SIGKILL"))
  const newToken = new URL(withNewToken.pageUrl).searchParams.get("t")
  assert.match(String(newToken), /^[\w-]{32}$/)
  assert.notEqual(newToken, token)
  assert.equal((await fetch(withNewToken.pageUrl)).status, 200)
  assert.equal(await withNewToken.stop("SIGTERM"), 0)
  assert.equal(readKeptToken(), newToken)
})

test("serve refuses a port that is not one, and a port asked for that is taken", async (testContext) => {
  const { repo } = createRepoWithFilledPlan(testContext)
  assert.deepEqual(repo.runPrTree("", "serve", "--port", "http"), {
    exitCode: 2,
    output: "",
    errorOutput:
      '"--port http" is not a port: give a whole number from 0 (any free port) to 65535.\n',
  })
  assert.equal(repo.runPrTree("", "serve", "--port", "70000").exitCode, 2)
  assert.equal(repo.runPrTree("", "serve", "--port", "-1").exitCode, 2)

  // The folder of the clone's own files cannot be written: the server does not stay.
  const localFolder = path.join(repo.root, ".pr-tree/local")
  fs.chmodSync(localFolder, 0o555)
  const withoutItsFile = repo.runPrTree("", "serve", "--port", "0")
  fs.chmodSync(localFolder, 0o755)
  assert.equal(withoutItsFile.exitCode, 2)
  assert.match(
    withoutItsFile.errorOutput,
    /^The server was stopped: its file could not be written\. EACCES/,
  )

  const taken = await startServerOfRepo(testContext, repo)
  const refused = repo.runPrTree("", "serve", "--port", String(taken.port))
  assert.equal(refused.exitCode, 2)
  assert.match(
    refused.errorOutput,
    new RegExp(
      `^The server could not start on the port ${taken.port}: .*EADDRINUSE`,
    ),
  )
  assert.equal(
    fs.existsSync(path.join(repo.root, ".pr-tree/local/server.json")),
    false,
  )
})

test("without a port asked for, serve takes the settings' port or the next free one", async (testContext) => {
  const { repo } = createRepoWithFilledPlan(testContext)
  const taken = await startServerOfRepo(testContext, repo)
  repo.write(".pr-tree/settings.json", {
    ...JSON.parse(
      fs.readFileSync(path.join(repo.root, ".pr-tree/settings.json"), "utf8"),
    ),
    server: { port: taken.port },
  })
  // What a server that was killed left behind, nothing listening on its port since.
  const stopped = await startServerOfRepo(testContext, repo)
  await stopped.stop()
  repo.write(".pr-tree/local/server.json", {
    port: stopped.port,
    pid: process.pid,
    token: stopped.token,
    startedAt: "",
  })
  const serve = await startServeCommand(repo)
  testContext.after(() => serve.stop("SIGKILL"))
  assert.ok(Number(new URL(serve.pageUrl).port) > taken.port)
  assert.equal(await serve.stop("SIGINT"), 0)
})
