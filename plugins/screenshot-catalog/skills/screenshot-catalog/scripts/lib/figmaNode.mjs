// @ts-check
// A Figma node as a screenshot source: its link, and a fingerprint of what it draws. The
// fingerprint is a hash of the node as Figma's API describes it (layers, texts, colours,
// sizes, and the content of the components it uses), so a later reading tells whether the
// drawing changed since the picture was exported.
import crypto from "node:crypto"

// SCREENSHOT_CATALOG_FIGMA_API: another address for Figma's API, for the tests only.
const FIGMA_API =
  process.env.SCREENSHOT_CATALOG_FIGMA_API ?? "https://api.figma.com/v1"
const FIGMA_SITE = "https://www.figma.com"

/**
 * @typedef {{
 *   file_key: string,
 *   node_id: string,
 *   url: string,
 *   node_name: string,
 *   file_version: string,
 *   file_last_modified: string,
 *   node_hash: string,
 * }} FigmaNodeFingerprint
 *   `node_id` in the API's form, `87:91461`. `file_version` changes each time the file is
 *   saved, `node_hash` only when this node draws something else.
 */

/**
 * @param {string} url a link copied from Figma, e.g. https://www.figma.com/design/<key>/<name>?node-id=87-91461
 * @returns {{ fileKey: string, nodeId: string } | null} null when the link names no file or node
 */
export function parseFigmaNodeUrl(url) {
  let parsedUrl
  try {
    parsedUrl = new URL(url)
  } catch {
    return null
  }
  const fileKey = parsedUrl.pathname.match(/\/(?:design|file)\/([^/]+)/)?.[1]
  const nodeId = parsedUrl.searchParams.get("node-id")?.replace(/-/g, ":")
  return fileKey && nodeId ? { fileKey, nodeId } : null
}

/**
 * @param {string} fileKey
 * @param {string} nodeId in the API's form
 */
function buildFigmaNodeUrl(fileKey, nodeId) {
  return `${FIGMA_SITE}/design/${fileKey}/?node-id=${nodeId.replace(/:/g, "-")}`
}

/**
 * @param {string} fileKey
 * @param {string} nodeId in the API's form
 * @param {string | undefined} token a Figma personal access token that can read the file
 * @returns {Promise<FigmaNodeFingerprint>}
 * @throws with a one-sentence message: no token, token refused, node not found, network error
 */
export async function readFigmaNodeFingerprint(fileKey, nodeId, token) {
  if (!token) {
    throw new Error(
      "FIGMA_TOKEN is not set: a Figma personal access token that can read the file",
    )
  }
  const pathAndQuery = `/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`
  let response
  try {
    response = await fetch(`${FIGMA_API}${pathAndQuery}`, {
      headers: { "X-Figma-Token": token },
    })
  } catch (error) {
    throw new Error(
      `Figma could not be reached: ${/** @type {Error} */ (error).message}`,
    )
  }
  if (!response.ok) {
    throw new Error(
      `Figma answered ${response.status} for node ${nodeId} of file ${fileKey}`,
    )
  }
  const answer = await response.json()
  const node = answer.nodes?.[nodeId]?.document
  if (!node) {
    throw new Error(`node ${nodeId} is not in Figma file ${fileKey} any more`)
  }
  return {
    file_key: fileKey,
    node_id: nodeId,
    url: buildFigmaNodeUrl(fileKey, nodeId),
    node_name: node.name,
    file_version: String(answer.version),
    file_last_modified: answer.lastModified,
    node_hash: crypto
      .createHash("sha256")
      .update(JSON.stringify(node))
      .digest("hex"),
  }
}
