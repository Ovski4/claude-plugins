// @ts-check
// server.json: what tells a clone that its server runs, and where. Written when the
// server starts and removed when it stops, so that a second `pr-tree serve` finds the
// first instead of starting another.
import fs from "node:fs"
import path from "node:path"
import { readJsonFileIfThere } from "../lib/jsonFiles.mjs"
import { LOCAL_FOLDER } from "../lib/settings.mjs"

/**
 * @typedef {object} ServerFile
 * @property {number} port
 * @property {number} pid the process of the server
 * @property {string} token what every request must carry, random per start
 * @property {string} startedAt ISO 8601 in UTC
 */

/** The only address the server listens on: this machine's own. */
export const LOCAL_ADDRESS = "127.0.0.1"
/** The header a request under /api carries the token in. */
export const TOKEN_HEADER = "x-pr-tree-token"
// How long a server named by server.json is given to answer before it is taken for gone.
const LONGEST_WAIT_FOR_RUNNING_SERVER_MS = 2000

/** @param {string} mainCheckout */
const locateServerFile = (mainCheckout) =>
  path.join(mainCheckout, LOCAL_FOLDER, "server.json")

/**
 * @param {{ port: number, token: string }} server
 * @returns {string} the address the developer opens: the page, with the token
 */
export const buildPageUrl = ({ port, token }) =>
  `http://${LOCAL_ADDRESS}:${port}/?t=${token}`

/**
 * @param {string} mainCheckout
 * @returns {Promise<ServerFile | null>} the server of this clone when it answers to its
 *   token; null when none runs, even if a server that was killed left its file behind
 *   and another program took its port or its process number since
 */
export async function findRunningServer(mainCheckout) {
  /** @type {ServerFile | null} */
  const serverFile = readJsonFileIfThere(locateServerFile(mainCheckout))
  if (!serverFile) return null
  const doesAnswer = await fetch(
    `http://${LOCAL_ADDRESS}:${serverFile.port}/api/plans`,
    {
      headers: { [TOKEN_HEADER]: serverFile.token },
      signal: AbortSignal.timeout(LONGEST_WAIT_FOR_RUNNING_SERVER_MS),
    },
  ).then(
    (answer) => answer.ok,
    () => false,
  )
  return doesAnswer ? serverFile : null
}

/**
 * @param {string} mainCheckout
 * @param {ServerFile} serverFile
 */
export function writeServerFile(mainCheckout, serverFile) {
  const file = locateServerFile(mainCheckout)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  // It holds the token: only the developer's own account reads it, from its first byte.
  // The file a server that was killed left behind may be readable by others: removed.
  fs.rmSync(file, { force: true })
  fs.writeFileSync(file, `${JSON.stringify(serverFile, null, 2)}\n`, {
    mode: 0o600,
  })
}

/** @param {string} mainCheckout */
export const removeServerFile = (mainCheckout) =>
  fs.rmSync(locateServerFile(mainCheckout), { force: true })
