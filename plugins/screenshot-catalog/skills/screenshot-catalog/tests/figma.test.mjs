import assert from "node:assert/strict"
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import test from "node:test"

import { makeRepository, runScriptInBackground, writePng } from "./support.mjs"

const FILE_KEY = "AbC123"
const NODE_ID = "943:3"
const NODE_URL = `https://www.figma.com/design/${FILE_KEY}/Checkout?node-id=943-3`
const TOKEN = "token-that-reads-the-file"

/**
 * A stand-in for Figma's API: answers `/files/<key>/nodes?ids=<id>` with the nodes of
 * `nodesById`, which a test changes to play a designer's edit, and refuses another token.
 */
async function startFakeFigma() {
  /** @type {Map<string, object>} */
  const nodesById = new Map([
    [NODE_ID, { id: NODE_ID, name: "Checkout · Address", type: "FRAME" }],
  ])
  let fileVersion = 1
  const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url ?? "", "http://localhost")
    if (request.headers["x-figma-token"] !== TOKEN) {
      response.writeHead(403).end()
      return
    }
    if (requestUrl.pathname !== `/files/${FILE_KEY}/nodes`) {
      response.writeHead(404).end()
      return
    }
    const nodeId = requestUrl.searchParams.get("ids") ?? ""
    const node = nodesById.get(nodeId)
    response.writeHead(200, { "content-type": "application/json" })
    response.end(
      JSON.stringify({
        version: String(fileVersion),
        lastModified: `2026-12-${String(10 + fileVersion).padStart(2, "0")}T09:00:00Z`,
        nodes: node ? { [nodeId]: { document: node } } : {},
      }),
    )
  })
  await new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(null)),
  )
  const { port } = /** @type {import("node:net").AddressInfo} */ (
    server.address()
  )
  return {
    environment: {
      SCREENSHOT_CATALOG_FIGMA_API: `http://127.0.0.1:${port}`,
      FIGMA_TOKEN: TOKEN,
    },
    /** @param {object | undefined} node undefined deletes it */
    redrawNode(node) {
      fileVersion += 1
      if (node) nodesById.set(NODE_ID, node)
      else nodesById.delete(NODE_ID)
    },
    close: () => server.close(),
  }
}

const START_OF_FIGMA_EXPORT = [
  "checkout-address-design",
  "ready-for-dev",
  "--about",
  "The checkout address form as the designer drew it",
  "--source-kind",
  "figma",
  "--figma-url",
  NODE_URL,
]

/**
 * @param {string} repositoryRoot
 * @param {Record<string, string | undefined>} environment
 * @returns {Promise<string>} the closed set's folder
 */
async function fileFigmaExport(repositoryRoot, environment) {
  const started = await runScriptInBackground(
    "start",
    repositoryRoot,
    START_OF_FIGMA_EXPORT,
    environment,
  )
  assert.equal(started.exitCode, 0, started.errors)
  const setFolder = /** @type {string} */ (
    started.output.trim().split("\n").at(-1)
  )
  writePng(path.join(setFolder, "1-frame.png"), 1440, 900)
  const finished = await runScriptInBackground(
    "finish",
    repositoryRoot,
    [setFolder],
    environment,
  )
  assert.equal(finished.exitCode, 0, finished.errors)
  return setFolder
}

/** @param {string} setFolder */
function readCaptureOf(setFolder) {
  return JSON.parse(
    fs.readFileSync(path.join(setFolder, "capture.json"), "utf8"),
  )
}

/**
 * @param {string} repositoryRoot
 * @param {Record<string, string | undefined>} environment
 */
async function findOnlySet(repositoryRoot, environment) {
  const result = await runScriptInBackground(
    "find",
    repositoryRoot,
    ["--json"],
    environment,
  )
  assert.equal(result.exitCode, 0, result.errors)
  const { capture_sets: captureSets } = JSON.parse(result.output)
  assert.equal(captureSets.length, 1)
  return captureSets[0]
}

test("a Figma export records the node's link and fingerprint, and no git facts", async () => {
  const figma = await startFakeFigma()
  try {
    const repositoryRoot = makeRepository()
    const setFolder = await fileFigmaExport(repositoryRoot, figma.environment)
    const capture = readCaptureOf(setFolder)
    assert.equal(capture.git, undefined)
    assert.equal(capture.source.kind, "figma")
    assert.equal(capture.source.file_key, FILE_KEY)
    assert.equal(capture.source.node_id, NODE_ID)
    assert.equal(capture.source.node_name, "Checkout · Address")
    assert.equal(
      capture.source.url,
      `https://www.figma.com/design/${FILE_KEY}/?node-id=943-3`,
    )
    assert.equal(capture.source.file_version, "1")
    assert.match(capture.source.node_hash, /^[0-9a-f]{64}$/)
    const subjectDefaults = JSON.parse(
      fs.readFileSync(
        path.join(path.dirname(setFolder), "subject.json"),
        "utf8",
      ),
    )
    assert.equal(subjectDefaults.figma_url, capture.source.url)
    assert.equal(subjectDefaults.source_paths, undefined)
  } finally {
    figma.close()
  }
})

test("a second export of a Figma subject reuses its node link", async () => {
  const figma = await startFakeFigma()
  try {
    const repositoryRoot = makeRepository()
    await fileFigmaExport(repositoryRoot, figma.environment)
    const result = await runScriptInBackground(
      "start",
      repositoryRoot,
      ["checkout-address-design", "again", "--source-kind", "figma"],
      figma.environment,
    )
    assert.equal(result.exitCode, 0, result.errors)
    const setFolder = /** @type {string} */ (
      result.output.trim().split("\n").at(-1)
    )
    assert.equal(readCaptureOf(setFolder).source.node_id, NODE_ID)
  } finally {
    figma.close()
  }
})

for (const [
  caseName,
  startArguments,
  environment,
  expectedExitCode,
  expectedError,
] of [
  [
    "without FIGMA_TOKEN",
    START_OF_FIGMA_EXPORT,
    { FIGMA_TOKEN: "" },
    3,
    /FIGMA_TOKEN is not set/,
  ],
  [
    "with a token Figma refuses",
    START_OF_FIGMA_EXPORT,
    { FIGMA_TOKEN: "other" },
    3,
    /Figma answered 403/,
  ],
  [
    "with a source path",
    [...START_OF_FIGMA_EXPORT, "--source-path", "src/screen"],
    {},
    1,
    /give --figma-url, not --source-path/,
  ],
  [
    "with a link that names no node",
    [
      "checkout-address-design",
      "x",
      "--about",
      "x",
      "--source-kind",
      "figma",
      "--figma-url",
      `https://www.figma.com/design/${FILE_KEY}/Checkout`,
    ],
    {},
    1,
    /must be the link of a node/,
  ],
  [
    "for an app with a Figma link",
    [
      "screen",
      "x",
      "--about",
      "x",
      "--source-kind",
      "app",
      "--source-path",
      "src/screen",
      "--figma-url",
      NODE_URL,
    ],
    {},
    1,
    /--figma-url goes with --source-kind figma only/,
  ],
]) {
  test(`start refuses a Figma export ${caseName}`, async () => {
    const figma = await startFakeFigma()
    try {
      const repositoryRoot = makeRepository()
      const result = await runScriptInBackground(
        "start",
        repositoryRoot,
        /** @type {string[]} */ (startArguments),
        {
          ...figma.environment,
          .../** @type {Record<string, string>} */ (environment),
        },
      )
      assert.equal(result.exitCode, expectedExitCode)
      assert.match(result.errors, /** @type {RegExp} */ (expectedError))
    } finally {
      figma.close()
    }
  })
}

test("finish refuses a Figma export whose node was redrawn since start", async () => {
  const figma = await startFakeFigma()
  try {
    const repositoryRoot = makeRepository()
    const started = await runScriptInBackground(
      "start",
      repositoryRoot,
      START_OF_FIGMA_EXPORT,
      figma.environment,
    )
    const setFolder = /** @type {string} */ (
      started.output.trim().split("\n").at(-1)
    )
    writePng(path.join(setFolder, "1-frame.png"), 1440, 900)
    figma.redrawNode({
      id: NODE_ID,
      name: "Checkout · Address",
      type: "FRAME",
      visible: false,
    })
    const result = await runScriptInBackground(
      "finish",
      repositoryRoot,
      [setFolder],
      figma.environment,
    )
    assert.equal(result.exitCode, 1)
    assert.match(result.errors, /the Figma node draws something else now/)
  } finally {
    figma.close()
  }
})

test("find says a Figma export is reusable while its node draws the same thing", async () => {
  const figma = await startFakeFigma()
  try {
    const repositoryRoot = makeRepository()
    await fileFigmaExport(repositoryRoot, figma.environment)
    figma.redrawNode({ id: NODE_ID, name: "Checkout · Address", type: "FRAME" })
    const found = await findOnlySet(repositoryRoot, figma.environment)
    assert.equal(found.verdict, "design unchanged")
    assert.match(
      found.advice,
      /^design unchanged in Figma since .*: reusable\.$/,
    )
  } finally {
    figma.close()
  }
})

test("find says to export again a Figma node that was redrawn, with the file's save date", async () => {
  const figma = await startFakeFigma()
  try {
    const repositoryRoot = makeRepository()
    await fileFigmaExport(repositoryRoot, figma.environment)
    figma.redrawNode({
      id: NODE_ID,
      name: "Checkout · Address",
      type: "FRAME",
      visible: false,
    })
    const found = await findOnlySet(repositoryRoot, figma.environment)
    assert.equal(found.verdict, "design changed")
    assert.match(
      found.advice,
      /design changed in Figma since .*, file saved 2026-12-12: export it again\./,
    )
  } finally {
    figma.close()
  }
})

for (const [caseName, changeBeforeFind, environment, expectedReason] of [
  [
    "without FIGMA_TOKEN",
    () => {},
    { FIGMA_TOKEN: "" },
    /FIGMA_TOKEN is not set/,
  ],
  [
    "once the node is deleted",
    (/** @type {Awaited<ReturnType<typeof startFakeFigma>>} */ figma) =>
      figma.redrawNode(undefined),
    {},
    /node 943:3 is not in Figma file AbC123 any more/,
  ],
]) {
  test(`find can't tell whether a Figma export is still right ${caseName}`, async () => {
    const figma = await startFakeFigma()
    try {
      const repositoryRoot = makeRepository()
      await fileFigmaExport(repositoryRoot, figma.environment)
      const playChange = /** @type {Function} */ (changeBeforeFind)
      playChange(figma)
      const found = await findOnlySet(repositoryRoot, {
        ...figma.environment,
        .../** @type {Record<string, string>} */ (environment),
      })
      assert.equal(found.verdict, "can't tell")
      assert.match(found.reason, /** @type {RegExp} */ (expectedReason))
    } finally {
      figma.close()
    }
  })
}

test("find prints the Figma node a set was exported from, and leaves it out of --path", async () => {
  const figma = await startFakeFigma()
  try {
    const repositoryRoot = makeRepository()
    await fileFigmaExport(repositoryRoot, figma.environment)
    const printed = await runScriptInBackground(
      "find",
      repositoryRoot,
      [],
      figma.environment,
    )
    assert.match(
      printed.output,
      /on Figma node Checkout · Address \(https:\/\/www\.figma\.com\/design\/AbC123\/\?node-id=943-3\), figma, 1 image\(s\): 1-frame\.png/,
    )
    const byPath = await runScriptInBackground(
      "find",
      repositoryRoot,
      ["--path", "."],
      figma.environment,
    )
    assert.match(byPath.output, /No capture set found\./)
  } finally {
    figma.close()
  }
})
