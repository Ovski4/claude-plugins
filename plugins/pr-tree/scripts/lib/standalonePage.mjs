// @ts-check
// The page as one HTML file that opens without a server: its styles, its scripts and what
// it draws are pasted into page/page.html. Nothing is fetched from the network.
import fs from "node:fs"
import { fileURLToPath } from "node:url"

/** @param {string} file from the folder scripts/page: "page.css", "scripts/dom.mjs" */
export const readPageFile = (file) =>
  fs.readFileSync(
    fileURLToPath(new URL(`../page/${file}`, import.meta.url)),
    "utf8",
  )

/**
 * The page's scripts, in the order they are pasted: each may use what the ones before it
 * declare. The last one starts the page.
 */
const PAGE_SCRIPTS = [
  "../lib/planRules/ruleCatalog.mjs",
  "../lib/describeAnswer.mjs",
  "../lib/developerMoveOfLeafStatus.mjs",
  "followQueueTexts.mjs",
  "followTexts.mjs",
  "pageTexts.mjs",
  "scripts/browserMemory.mjs",
  "scripts/dom.mjs",
  "scripts/corrections.mjs",
  "scripts/compose.mjs",
  "scripts/header.mjs",
  "scripts/dialogs.mjs",
  "scripts/planParts.mjs",
  "scripts/choices.mjs",
  "scripts/breakdown.mjs",
  "scripts/leafPanel.mjs",
  "scripts/planFacts.mjs",
  "scripts/planChangeList.mjs",
  "scripts/sendToInbox.mjs",
  "scripts/bar.mjs",
  "scripts/planView.mjs",
  "scripts/followProof.mjs",
  "scripts/followCompose.mjs",
  "scripts/followMarks.mjs",
  "scripts/followTree.mjs",
  "scripts/followMoves.mjs",
  "scripts/followNodePanel.mjs",
  "scripts/followQuestionEvidence.mjs",
  "scripts/followQuestionsView.mjs",
  "scripts/followQueue.mjs",
  "scripts/agentsAtATime.mjs",
  "scripts/followView.mjs",
  "scripts/liveState.mjs",
  "scripts/viewTabs.mjs",
  "scripts/main.mjs",
]

// Each comment of page/page.html is replaced: by the repo's language, the tab icon, the header, the
// styles, the scripts, and the data the scripts draw.
const PLACEHOLDERS_IN_PAGE = {
  projectLanguage: "/*PROJECT_LANGUAGE*/",
  favicon: "<!--PAGE_FAVICON-->",
  header: "<!--PAGE_HEADER-->",
  styles: "/*PAGE_STYLES*/",
  script: "/*PAGE_SCRIPT*/",
  data: "/*PAGE_DATA*/",
}

/**
 * @returns {string} the tab icon of every page pr-tree serves, as a link holding the
 *   drawing itself: a page fetches nothing, and a standalone file keeps its icon
 */
export const buildFaviconLink = () =>
  `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(readPageFile("favicon.svg"))}" />`

/**
 * A module as the page takes it. The scripts of the page are modules, so that the tests
 * can load each of them; pasted one after the other in one plain script, they share
 * their names, and need neither "import" nor "export". A module of the page imports and
 * exports by name only: a default export, a name changed on the way or a module imported
 * for what it does when loaded have no meaning in one plain script.
 * @param {string} moduleText
 */
export function turnModuleIntoPlainScript(moduleText) {
  const formWithoutMeaningOncePasted =
    /^import (\{[^}]*?\bas\b|\* as |")|^export (default|\{|\*)/m.exec(
      moduleText,
    )
  if (formWithoutMeaningOncePasted)
    throw new Error(
      `A script of the page imports and exports by name only, not with "${formWithoutMeaningOncePasted[0].split("\n").at(-1)?.trim()}".`,
    )
  return moduleText
    .replace(/^import [^;]*? from "[^"]+"\n/gms, "")
    .replace(/^export /gm, "")
}

/**
 * @returns {string} the one script of the page: every module, in the order each needs
 *   the others, then the call that starts the page
 */
export const buildPageScript = () =>
  [
    // The modules are strict by nature: pasted, they stay so.
    '"use strict"',
    ...PAGE_SCRIPTS.map((script) =>
      turnModuleIntoPlainScript(readPageFile(script)),
    ),
    "startPage()",
  ].join("\n")

/**
 * @param {object} input
 * @param {"fr" | "en"} input.projectLanguage the language of the repo: the page's own
 *   until the developer picks another in its settings
 * @param {unknown} input.pageData what the page draws
 * @returns {string} the page, as the text of one HTML file
 */
export function buildStandalonePage({ projectLanguage, pageData }) {
  // "<" is escaped so that a text holding "</script>" cannot close the data's script.
  const pageDataAsJson = JSON.stringify(pageData).replace(/</g, "\\u003c")
  return readPageFile("page.html")
    .replace(PLACEHOLDERS_IN_PAGE.projectLanguage, projectLanguage)
    .replace(PLACEHOLDERS_IN_PAGE.favicon, buildFaviconLink)
    .replace(PLACEHOLDERS_IN_PAGE.header, () => readPageFile("pageHeader.html"))
    .replace(PLACEHOLDERS_IN_PAGE.styles, () =>
      ["pageBase.css", "page.css", "followQuestions.css"]
        .map(readPageFile)
        .join("\n"),
    )
    .replace(PLACEHOLDERS_IN_PAGE.script, buildPageScript)
    .replace(PLACEHOLDERS_IN_PAGE.data, () => pageDataAsJson)
}
