// @ts-check
// The sources a plan is built on: the approved specs files the developer gives. Each is
// copied into the plan folder, so that the plan keeps what it was built on even when the
// original changes. Only a file that carries its approval is taken: a plan is never cut
// from a draft.
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { keepProblems } from "./commandFailure.mjs"

/** Where the copies are kept, from the plan folder. A leaf names its specs file this way. */
const SPECS_SOURCES_FOLDER = "sources/specs"

// The line a specs file carries once the developer approved it, as the skill
// figma-component-specs writes it. The dependency is this format, not that skill's code.
const APPROVAL_LINE = /^Approved by the developer on (\d{4}-\d{2}-\d{2})\b/m
// One section per component: "## DayTimeline — To create".
const COMPONENT_HEADING = /^## (.+?)(?: — (.+))?$/gm

/**
 * @typedef {object} SpecsSource an approved specs file given to the plan
 * @property {string} file where its copy is, from the plan folder:
 *   "sources/specs/editor-modes.md"
 * @property {string} approvedOn the day the developer approved it, "2026-11-26"
 * @property {string} sha256 of the copy: tells whether the original changed since
 * @property {{ name: string, verdict: string | null }[]} components its sections, one
 *   per component; `verdict` is what the specs say of the component in the code ("To
 *   create", "To adapt"), null when the heading gives none
 */

/**
 * @param {string} specsText the content of a specs file
 * @returns {{ approvedOn: string | null, components: SpecsSource["components"] }}
 *   `approvedOn` is null for a draft
 */
export function parseSpecsFile(specsText) {
  return {
    approvedOn: APPROVAL_LINE.exec(specsText)?.[1] ?? null,
    components: [...specsText.matchAll(COMPONENT_HEADING)].map(
      ([, name, verdict]) => ({ name: name.trim(), verdict: verdict ?? null }),
    ),
  }
}

/**
 * The name of a specs file's copy. A specs file is usually called "specs.md" in a folder
 * named after its screens, so the folder's name is what tells two of them apart.
 * @param {string} specsFile the path the developer gave
 */
const nameSpecsCopy = (specsFile) =>
  `${path.basename(path.dirname(path.resolve(specsFile)))}.md`

/**
 * What keeps the given specs files from being sources of a plan.
 * @param {string[]} specsFiles absolute paths
 * @returns {string[]}
 */
export function listSpecsFilesProblems(specsFiles) {
  const copyNames = specsFiles.map(nameSpecsCopy)
  return specsFiles.flatMap((specsFile, fileIndex) => {
    if (!fs.existsSync(specsFile)) return [`${specsFile} does not exist`]
    const { approvedOn } = parseSpecsFile(fs.readFileSync(specsFile, "utf8"))
    return keepProblems([
      approvedOn === null &&
        `${specsFile} is a draft: it has no line "Approved by the developer on <date>"`,
      copyNames.indexOf(copyNames[fileIndex]) !== fileIndex &&
        `${specsFile} would be copied as ${copyNames[fileIndex]}, like another specs file: give files of folders with different names`,
    ])
  })
}

/**
 * Replaces the plan's specs sources by copies of the given files.
 * @param {string} planFolder
 * @param {string[]} specsFiles absolute paths of approved specs files
 */
export function copySpecsSources(planFolder, specsFiles) {
  const sourcesFolder = path.join(planFolder, SPECS_SOURCES_FOLDER)
  // Read before the earlier set is removed: a given file may be one of that set.
  const copies = specsFiles.map((specsFile) => ({
    copyName: nameSpecsCopy(specsFile),
    specsText: fs.readFileSync(specsFile, "utf8"),
  }))
  fs.rmSync(sourcesFolder, { recursive: true, force: true })
  fs.mkdirSync(sourcesFolder, { recursive: true })
  for (const { copyName, specsText } of copies)
    fs.writeFileSync(path.join(sourcesFolder, copyName), specsText)
}

/**
 * @param {string} planFolder
 * @returns {SpecsSource[]} the specs files copied into the plan folder, by name
 */
export function readSpecsSources(planFolder) {
  const sourcesFolder = path.join(planFolder, SPECS_SOURCES_FOLDER)
  if (!fs.existsSync(sourcesFolder)) return []
  return fs
    .readdirSync(sourcesFolder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name)
    .sort()
    .flatMap((copyName) => {
      const specsText = fs.readFileSync(
        path.join(sourcesFolder, copyName),
        "utf8",
      )
      const { approvedOn, components } = parseSpecsFile(specsText)
      // What the folder holds beside the copies (a file the system or a person left
      // there) is no source of the plan.
      return approvedOn === null
        ? []
        : [
            {
              file: `${SPECS_SOURCES_FOLDER}/${copyName}`,
              approvedOn,
              sha256: crypto
                .createHash("sha256")
                .update(specsText)
                .digest("hex"),
              components,
            },
          ]
    })
}
