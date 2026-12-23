// @ts-check
// The developer's acceptance of a leaf's size over the plan's limit, in their own words.
// Over the limit the code step fails and the gate stays closed; when the developer
// accepts the size as it is, the orchestrator or the agent records it with
// `pr-tree lines --accepted "<the developer's words>"`. The acceptance covers the size
// the leaf had then: once the leaf grows past it, the gate closes again. The size stays
// reported as over the limit, marked accepted. The words are attested, not observed.
import path from "node:path"
import { keepAcceptedFile, readAcceptedFile } from "./jsonFiles.mjs"

const SIZE_ACCEPTANCE_FILE = "size-acceptance.json"

/**
 * @typedef {object} SizeAcceptance
 * @property {number} acceptedLines the leaf's size compared with the limit when the
 *   developer accepted it: its added or modified lines, the declared moved lines taken off
 * @property {"weighted" | "raw"} lineKind how `acceptedLines` counts: `weighted`, each
 *   file's lines multiplied by its weight ("lineCap.weights"), as the limit is; `raw`,
 *   every line counted 1, for an acceptance recorded before the count had weights. A
 *   later size is compared with it counted the same way.
 * @property {string} words what the developer said, verbatim
 * @property {string} acceptedAt when it was recorded (ISO 8601 in UTC)
 * @property {string} head the commit the worktree was on when it was recorded
 */

/**
 * Records the developer's acceptance, in place of an earlier one.
 * @param {string} leafFolder
 * @param {SizeAcceptance} acceptance
 */
export const recordSizeAcceptance = (leafFolder, acceptance) =>
  keepAcceptedFile(
    path.join(leafFolder, SIZE_ACCEPTANCE_FILE),
    JSON.stringify(acceptance, null, 2),
  )

/**
 * @param {string} leafFolder
 * @returns {SizeAcceptance | null} null when the developer accepted no size over the limit
 */
export function readSizeAcceptance(leafFolder) {
  const keptAcceptance = readAcceptedFile(
    path.join(leafFolder, SIZE_ACCEPTANCE_FILE),
  )?.content
  // A file without "lineKind" was written before the count had weights.
  return keptAcceptance ? { lineKind: "raw", ...keptAcceptance } : null
}
