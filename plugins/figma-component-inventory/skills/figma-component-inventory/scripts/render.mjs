// @ts-check
// Usage: node scripts/render.mjs <out-dir> [--approve]
// Checks verdicts.json against candidates.json, then writes inventory.html: the capture of the
// Figma screen with one numbered outline per component, coloured by verdict.
// Nothing is drawn while a check fails: every problem is listed and the exit code is 3.
// --approve is run once the developer says in the conversation that he approves; it is refused
// while a verdict is "to-decide", and when verdicts.json changed since inventory.html was drawn
// (exit code 4). It stamps verdicts.json and writes inventory.md, the list the next steps of
// the workflow read. The stamp holds a hash of the verdicts: any later change makes the page a
// draft again. inventory.md also lists the lines the repo's Figma-to-code map lacks for the
// reused components, for the change that first uses each one: the command never writes a file
// of the repo.
// Run from inside the repo whose code is judged: the code paths of verdicts.json are checked against it.
import fs from "node:fs"
import path from "node:path"
import { checkApprovalAsked } from "./lib/approval.mjs"
import { writeInventoryIndex } from "./lib/inventoryIndex.mjs"
import { buildInventorySummary } from "./lib/inventorySummary.mjs"
import { buildFigmaNodeUrl } from "./lib/figma.mjs"
import {
  listMapLinesToAdd,
  readFigmaToCodeMapText,
} from "./lib/figmaToCodeMap.mjs"
import { CommandFailure } from "./lib/commandFailure.mjs"
import { translateForWrittenFiles } from "./lib/languages.mjs"
import { findRepoRoot } from "./lib/gitRepo.mjs"
import { buildPageDrawing } from "./lib/pageDrawing.mjs"
import { readProjectSettings } from "./lib/projectSettings.mjs"
import {
  readCaptureAsDataUrl,
  readPageData,
  writeStandalonePage,
} from "./lib/standalonePage.mjs"
import {
  applyVerdictsToCandidates,
  buildApproval,
  hashVerdicts,
  VERDICTS_HASH_KEY,
  listNumbersStillToDecide,
  listVerdictProblems,
  NOT_A_COMPONENT_KEY,
  readStandingApprovalDate,
  VERDICTS,
  VERDICT_KEYS,
} from "./lib/verdicts.mjs"

const EXIT_CODE_FAILED = 1
const EXIT_CODE_INVALID_VERDICTS = 3
const USAGE = "Usage: node scripts/render.mjs <out-dir> [--approve]"
const PAGE_FILE_NAME = "inventory.html"
const PAGE_FOLDER = path.join(import.meta.dirname, "page")
// Builds the text of the developer's corrections, in the page.
const FEEDBACK_TEXT_MODULE = path.join(
  import.meta.dirname,
  "lib",
  "feedbackText.mjs",
)

function main() {
  const commandArguments = process.argv.slice(2)
  const outDir = commandArguments.find((argument) => !argument.startsWith("--"))
  if (!outDir) throw new CommandFailure(USAGE, EXIT_CODE_FAILED)
  /** @param {string} fileName */
  const readJson = (fileName) =>
    JSON.parse(fs.readFileSync(path.join(outDir, fileName), "utf8"))
  const { fingerprint, screens, candidates } = readJson("candidates.json")
  /** @type {import("./lib/verdicts.mjs").VerdictsFile} */
  const verdictsFile = readJson("verdicts.json")
  const repoRoot = findRepoRoot()
  const { figmaToCodeMap, language } = readProjectSettings(repoRoot)

  const problems = listVerdictProblems({
    candidates,
    figmaVersionOfCandidates: fingerprint.figma.version,
    verdictsFile,
    doesCodePathExist: (codePath) =>
      fs.existsSync(path.join(repoRoot, codePath)),
  })
  if (problems.length) {
    const message = `verdicts.json: ${problems.length} problem(s), nothing drawn\n- ${problems.join("\n- ")}`
    throw new CommandFailure(message, EXIT_CODE_INVALID_VERDICTS)
  }
  const judgedCandidates = applyVerdictsToCandidates(
    candidates,
    verdictsFile.verdicts,
  )

  const candidatesStillToDecide = listNumbersStillToDecide(
    judgedCandidates,
  ).map((number) => `candidate ${number}`)
  const pageFile = path.join(outDir, PAGE_FILE_NAME)
  const isApproving = checkApprovalAsked({
    commandArguments,
    stillToDecide: candidatesStillToDecide,
    pageFile,
    readHashOnThePage: () => readPageData(pageFile)?.[VERDICTS_HASH_KEY],
    contentToApprove: verdictsFile.verdicts,
  })
  // Read before the approval is stamped: a missing map stops the command with nothing written,
  // instead of leaving an approved inventory without its inventory.md.
  const mapTextForApproval =
    isApproving && figmaToCodeMap !== null
      ? readFigmaToCodeMapText(repoRoot, figmaToCodeMap)
      : null
  if (isApproving) {
    verdictsFile.approval = buildApproval(verdictsFile.verdicts, new Date())
    fs.writeFileSync(
      path.join(outDir, "verdicts.json"),
      JSON.stringify(verdictsFile, null, 2),
    )
  }
  const approvalDate = readStandingApprovalDate(verdictsFile)
  if (verdictsFile.approval && !approvalDate) {
    console.error(
      `The verdicts changed since the approval of ${verdictsFile.approval.date}: the page is a draft again`,
    )
  }

  const verdictsOfOutlines = new Set(
    judgedCandidates.flatMap((candidate) =>
      candidate.instances.map((instance) => instance.verdict),
    ),
  )
  const verdicts = VERDICT_KEYS.map((key) => ({
    key,
    color: VERDICTS[key].color,
    // The legend names only the verdicts the page draws.
    isDrawnOnThePage: verdictsOfOutlines.has(key),
  }))
  const inventory = {
    approvalDate,
    // What keeps the page from inviting the developer to approve, as the script counts it.
    stillToDecideCount: candidatesStillToDecide.length,
    verdicts,
    // The correction form offers every verdict, and one more for what is no component.
    correctionVerdictKeys: [...VERDICT_KEYS, NOT_A_COMPONENT_KEY],
    // Corrections kept in the browser are dropped once the verdicts change.
    [VERDICTS_HASH_KEY]: hashVerdicts(verdictsFile.verdicts),
    ...buildPageDrawing({
      screens: screens.map(
        /** @param {import("./lib/pageDrawing.mjs").ScreenToDraw & { nodeId: string, capture: { file: string } }} screen */
        (screen) => ({
          ...screen,
          figmaUrl: buildFigmaNodeUrl(fingerprint.figma.fileKey, screen.nodeId),
          captureDataUrl: readCaptureAsDataUrl(
            path.join(outDir, screen.capture.file),
          ),
        }),
      ),
      judgedCandidates,
      fingerprint,
    }),
  }
  writeStandalonePage({
    pageFolder: PAGE_FOLDER,
    feedbackTextModule: FEEDBACK_TEXT_MODULE,
    projectLanguage: language,
    pageData: inventory,
    pageFile,
  })

  const outlinedInstances = judgedCandidates
    .filter((candidate) => candidate.outlined)
    .flatMap((candidate) => candidate.instances)
  const instancesByVerdict = Map.groupBy(
    outlinedInstances,
    (instance) => instance.verdict,
  )
  const countsPerVerdict = VERDICT_KEYS.filter((key) =>
    instancesByVerdict.has(key),
  ).map(
    (key) =>
      `${translateForWrittenFiles(`verdict.${key}`)} ${instancesByVerdict.get(key)?.length}`,
  )
  console.log(pageFile)
  console.log(countsPerVerdict.join(" · "))
  console.log(
    approvalDate
      ? `Approved on ${approvalDate}`
      : "Draft: not approved by the developer",
  )

  if (isApproving && approvalDate) {
    const summaryFile = path.join(outDir, "inventory.md")
    const mapLinesToAdd =
      figmaToCodeMap === null || mapTextForApproval === null
        ? undefined
        : {
            figmaToCodeMap,
            lines: listMapLinesToAdd(
              mapTextForApproval,
              judgedCandidates,
              approvalDate,
            ),
          }
    fs.writeFileSync(
      summaryFile,
      buildInventorySummary({
        screens,
        fingerprint,
        approvalDate,
        judgedCandidates,
        mapLinesToAdd,
      }),
    )
    console.log(summaryFile)
    if (mapLinesToAdd?.lines.length)
      console.log(
        `inventory.md lists the lines ${figmaToCodeMap} lacks for ${mapLinesToAdd.lines.map(({ figmaName }) => figmaName).join(", ")}: each goes in the change that first uses its component`,
      )
  }
  // The list of every inventory beside this one, with where each stands.
  console.log(writeInventoryIndex(outDir))
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(
    error instanceof CommandFailure ? error.exitCode : EXIT_CODE_FAILED,
  )
}
