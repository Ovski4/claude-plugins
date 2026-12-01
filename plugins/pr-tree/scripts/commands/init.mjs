// @ts-check
// pr-tree init: prepares a repo for pr-tree. It writes the settings and the fixed text of
// the agent brief the repo then edits, creates the folders, and keeps the plans out of
// Git. A file that exists is never overwritten.
import fs from "node:fs"
import path from "node:path"
import { BRIEF_FIXED_PATH, readDefaultBriefFixed } from "../lib/briefFixed.mjs"
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import { LOCAL_FOLDER, SETTINGS_PATH } from "../lib/settings.mjs"

/** Where a repo keeps its own prompt for a step its AI tool has no command for. */
const PROMPTS_FOLDER = ".pr-tree/prompts"

/**
 * The settings a repo starts from: no package yet, and Claude Code as the tool, a cheaper
 * model writing and a stronger one reviewing.
 */
const STARTING_SETTINGS = {
  mainBranch: "main",
  packages: {},
  tools: {
    "claude-code": {
      label: "Claude Code",
      models: { orchestrator: "opus", agent: "sonnet", review: "opus" },
      steps: { simplify: "/simplify", review: "/code-review medium" },
    },
  },
  defaultTool: "claude-code",
}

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
        `${JSON.stringify(STARTING_SETTINGS, null, 2)}\n`,
      ),
      writeUnlessThere(BRIEF_FIXED_PATH, readDefaultBriefFixed()),
    ]
    for (const folder of [PROMPTS_FOLDER, LOCAL_FOLDER])
      fs.mkdirSync(path.join(mainCheckout, folder), { recursive: true })

    const gitignoreFile = path.join(mainCheckout, ".gitignore")
    const gitignore = fs.existsSync(gitignoreFile)
      ? fs.readFileSync(gitignoreFile, "utf8")
      : ""
    const ignoredFolder = `${LOCAL_FOLDER}/`
    const isLocalFolderIgnored = gitignore.split("\n").includes(ignoredFolder)
    if (!isLocalFolderIgnored)
      fs.writeFileSync(
        gitignoreFile,
        `${gitignore}${gitignore === "" || gitignore.endsWith("\n") ? "" : "\n"}${ignoredFolder}\n`,
      )
    print(
      [
        ...outcomes,
        `${isLocalFolderIgnored ? "kept" : "written"}: .gitignore, which leaves ${ignoredFolder} out of Git`,
        `Next: declare each package of the repo in ${SETTINGS_PATH}, with its setup and check commands; write the repo's own rules in ${BRIEF_FIXED_PATH}; then run pr-tree settings check.`,
      ].join("\n"),
    )
  },
}
