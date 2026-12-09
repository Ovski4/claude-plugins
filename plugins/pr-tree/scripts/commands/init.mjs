// @ts-check
// pr-tree init: prepares a repo for pr-tree. It writes the settings and the fixed text of
// the agent brief the repo then edits, creates the folders, and keeps the plans out of
// Git in this clone. A file that exists is never overwritten.
import fs from "node:fs"
import path from "node:path"
import { BRIEF_FIXED_PATH, readDefaultBriefFixed } from "../lib/briefFixed.mjs"
import { runGit, tryGit } from "../lib/gitFacts.mjs"
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import {
  LOCAL_FOLDER,
  PROMPTS_FOLDER,
  SETTINGS_PATH,
} from "../lib/settings.mjs"

const CLAUDE_CODE_TOOLS_FILE = new URL(
  "../../adapters/claude-code/settings.tools.json",
  import.meta.url,
)

/**
 * @returns {object} the settings a repo starts from: no package yet, and Claude Code as
 *   the tool, with the models and the step names its adapter gives
 */
const buildStartingSettings = () => ({
  mainBranch: "main",
  packages: {},
  tools: JSON.parse(fs.readFileSync(CLAUDE_CODE_TOOLS_FILE, "utf8")),
  defaultTool: "claude-code",
})

/** @type {import("../cli.mjs").Command} */
export const initCommand = {
  usage: "pr-tree init",
  argumentCount: 0,
  run(_, { currentFolder, print }) {
    const mainCheckout = findMainCheckout(currentFolder)
    /**
     * @param {string} file from the repo's root
     * @param {string} text
     * @returns {string} what was done, for the person who ran the command
     */
    const writeUnlessThere = (file, text) => {
      const absoluteFile = path.join(mainCheckout, file)
      if (fs.existsSync(absoluteFile)) return `kept: ${file}`
      fs.mkdirSync(path.dirname(absoluteFile), { recursive: true })
      fs.writeFileSync(absoluteFile, text)
      return `written: ${file}`
    }
    const outcomes = [
      writeUnlessThere(
        SETTINGS_PATH,
        `${JSON.stringify(buildStartingSettings(), null, 2)}\n`,
      ),
      writeUnlessThere(BRIEF_FIXED_PATH, readDefaultBriefFixed()),
    ]
    for (const folder of [PROMPTS_FOLDER, LOCAL_FOLDER])
      fs.mkdirSync(path.join(mainCheckout, folder), { recursive: true })

    const ignoredFolder = `${LOCAL_FOLDER}/`
    // Left out through the clone's own exclude file, which Git does not track: the repo's
    // history gets no change for pr-tree, and each clone that runs init leaves it out.
    const isLocalFolderIgnored =
      tryGit(mainCheckout, "check-ignore", "--quiet", ignoredFolder) !== null
    const excludeFile = path.resolve(
      mainCheckout,
      runGit(mainCheckout, "rev-parse", "--git-path", "info/exclude"),
    )
    if (!isLocalFolderIgnored) {
      const exclude = fs.existsSync(excludeFile)
        ? fs.readFileSync(excludeFile, "utf8")
        : ""
      fs.mkdirSync(path.dirname(excludeFile), { recursive: true })
      fs.writeFileSync(
        excludeFile,
        `${exclude}${exclude === "" || exclude.endsWith("\n") ? "" : "\n"}${ignoredFolder}\n`,
      )
    }
    print(
      [
        ...outcomes,
        isLocalFolderIgnored
          ? `kept: ${ignoredFolder} is already out of Git`
          : `written: ${path.relative(mainCheckout, excludeFile)}, which leaves ${ignoredFolder} out of Git in this clone`,
        `Next: declare each package of the repo in ${SETTINGS_PATH}, with its setup and check commands; write the repo's own rules in ${BRIEF_FIXED_PATH}; then run pr-tree settings check.`,
      ].join("\n"),
    )
  },
}
