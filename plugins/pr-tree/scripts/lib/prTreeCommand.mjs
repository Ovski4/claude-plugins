// @ts-check
// How an agent calls this CLI from its worktree: no AI tool puts `pr-tree` on the PATH of
// the agents it starts, so a brief gives the whole command once.
import { fileURLToPath } from "node:url"

const CLI_FILE = fileURLToPath(
  new URL("../../bin/pr-tree.mjs", import.meta.url),
)

/** The sentence of a brief that says what to type wherever it writes `pr-tree`. */
export const PR_TREE_COMMAND_SENTENCE = `\`pr-tree\` is not on your PATH: wherever this brief writes \`pr-tree\`, type \`node ${CLI_FILE}\`.`
