// @ts-check
// The repo's settings (.pr-tree/settings.json, versioned: they describe the code and the
// team) and the developer's preferences (they describe the person). Both are read from
// the main checkout, never from a leaf's worktree: an agent that edits its own copy of the
// settings must not change the commands the CLI runs to prove its work.
import fs from "node:fs"
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "./commandFailure.mjs"
import { listUnknownPlaceholders } from "./commandPlaceholders.mjs"
import { readCheckedJsonFile, writeJsonFile } from "./jsonFiles.mjs"
import { PACKAGE_COMMAND_STEPS } from "./runs.mjs"
import {
  checkJsonText,
  filledText,
  listOf,
  numberFromZeroToOne,
  objectOf,
  oneOf,
  optional,
  tableOf,
  wholeNumber,
} from "./shape.mjs"
import { STEP_OVERRIDES_SHAPE } from "./stepCatalog.mjs"
import { DEFAULT_TARGETS, TARGETS_CHOICES } from "./targetBranches.mjs"

export const SETTINGS_PATH = ".pr-tree/settings.json"
/** Git-ignored: the plans, their leaves' proofs, this clone's preferences. */
export const LOCAL_FOLDER = ".pr-tree/local"
/**
 * Versioned: the repo's own prompt for a step its AI tool has no command for, one file
 * per step, "<step id>.md".
 */
export const PROMPTS_FOLDER = ".pr-tree/prompts"
const CLONE_PREFERENCES_PATH = `${LOCAL_FOLDER}/preferences.json`
const DEVELOPER_PREFERENCES_PATH = ".config/pr-tree/preferences.json"

const PAGE_LANGUAGES = /** @type {const} */ (["fr", "en"])

/**
 * @typedef {object} PackageSettings
 * @property {string} path the package's folder, from the repo's root: "services/frontend"
 * @property {string[]} setup the commands that prepare a new worktree, run in order from
 *   the worktree's root by `pr-tree run setup`. May hold placeholders
 *   (commandPlaceholders.mjs).
 * @property {string[]} checks the commands that check a leaf's code (tests, type check,
 *   lint), run the same way by `pr-tree run checks`
 * @property {string[]} ciJobs the CI jobs that cover this package: "lint", "test"
 */

/**
 * @typedef {object} ToolSettings
 * @property {string} [label] the tool's name in the pages: "Claude Code"
 * @property {{ orchestrator?: string, agent?: string, review?: string }} [models] the model
 *   of each role. `review`: the reviewers an agent starts at the step "review"; without
 *   it they run on the agent's model.
 * @property {Record<string, string>} steps what an agent types in this tool for a step,
 *   per step id: { "simplify": "/simplify" }. Only the steps whose name differs per tool.
 * @property {string} [openPr] the tool's procedure to open a PR
 * @property {string} [screenshots] the tool's procedure to put captures in a PR
 */

/**
 * @typedef {object} LineCap how a leaf's size is counted and what it is held to
 * @property {number} target the weighted lines a leaf aims under, when the developer set
 *   no preference
 * @property {number} limit the weighted lines a leaf may never pass, when the developer
 *   set no preference
 * @property {string[]} excluded globs of the files left out of the count ("**\/*.css")
 * @property {{ glob: string, weight: number }[]} weights what one added or modified line
 *   of a file counts, from 0 to 1, for the files a glob matches: 0.5 makes 200 lines of
 *   tests count 100. The first glob that matches a file decides; a file no glob matches
 *   counts 1, and an excluded file stays out of the count. By default the test files
 *   weigh 0.5 (DEFAULT_LINE_WEIGHTS); a repo that sets the list replaces that default.
 */

/**
 * The settings with every default applied.
 * @typedef {object} Settings
 * @property {"fr" | "en"} language the pages' language until the developer picks another
 * @property {string} mainBranch
 * @property {string} worktreesFolder where the leaves' worktrees go, from the repo's root
 * @property {{ feature: string, leaf: string }} branchPatterns the names of the
 *   branches pr-tree creates: "feature/<ticket>", "<ticket>-<slug>". `<story>` is the
 *   story's key, `<ticket>` the leaf's ticket (or the feature branch's), `<slug>` the
 *   leaf's slug: "<story>-<slug>" names every leaf of NC-1500 "NC-1500-…" whatever its
 *   sub-task
 * @property {LineCap} lineCap
 * @property {string[]} exclusiveResources things only one agent may use at a time on
 *   this machine: "e2e-stack"
 * @property {Record<string, PackageSettings>} packages what a leaf's `package` can be
 * @property {string | null} lockfile "pnpm-lock.yaml"; null when the repo has none
 * @property {"required" | "optional" | "off"} planReview whether a fresh agent must
 *   review the plan before the developer approves it
 * @property {{ ports: Record<string, number> }} agentSlots `ports`: per name, the port
 *   the first agent gets; the second gets the next one, and so on
 * @property {Record<string, ToolSettings>} tools the AI tools this repo can run a plan with
 * @property {string | null} defaultTool a key of `tools`
 * @property {import("./stepCatalog.mjs").StepOverrides} steps
 * @property {{ baseUrl: string, statuses: Record<string, Record<string, string>> } | null} jira
 *   null: the repo does not use Jira
 * @property {{ pollSeconds: number, reviewCommentPollSeconds: number, selfReviewMarker: string, reviewedLabel: string | null }} github `pollSeconds`:
 *   how long an answer of GitHub is reused (60 by default). `reviewCommentPollSeconds`:
 *   how long the review threads of the plan's open pull requests are reused, so how
 *   soon `pr-tree wait` sees the developer's answer in one (30 by default); each reading
 *   is one query of about one point of GitHub's hourly allowance per open pull request.
 *   `selfReviewMarker`: a comment of a PR's
 *   author holding this text counts as the author's self-review, as a review would, for
 *   tools that post their review as a comment ("Claude PR Review" by default).
 *   `reviewedLabel`: how the developer says they reviewed a leaf's PR. null (the
 *   default): by marking it "ready for review". A label's name ("reviewed"): by putting
 *   that label on it, for a developer who keeps PRs as drafts until just before merging
 * @property {{ port: number }} server
 */

const COMMANDS = optional(listOf(filledText))

const SETTINGS_SHAPE = objectOf({
  language: optional(oneOf(PAGE_LANGUAGES)),
  mainBranch: optional(filledText),
  worktreesFolder: optional(filledText),
  branchPatterns: optional(
    objectOf({ feature: optional(filledText), leaf: optional(filledText) }),
  ),
  lineCap: optional(
    objectOf({
      target: optional(wholeNumber),
      limit: optional(wholeNumber),
      excluded: optional(listOf(filledText)),
      weights: optional(
        listOf(objectOf({ glob: filledText, weight: numberFromZeroToOne })),
      ),
    }),
  ),
  exclusiveResources: optional(listOf(filledText)),
  packages: optional(
    tableOf(
      objectOf({
        path: filledText,
        setup: COMMANDS,
        checks: COMMANDS,
        ciJobs: optional(listOf(filledText)),
      }),
    ),
  ),
  lockfile: optional(filledText),
  planReview: optional(oneOf(["required", "optional", "off"])),
  agentSlots: optional(objectOf({ ports: optional(tableOf(wholeNumber)) })),
  tools: optional(
    tableOf(
      objectOf({
        label: optional(filledText),
        models: optional(
          objectOf({
            orchestrator: optional(filledText),
            agent: optional(filledText),
            review: optional(filledText),
          }),
        ),
        steps: tableOf(filledText),
        openPr: optional(filledText),
        screenshots: optional(filledText),
      }),
    ),
  ),
  defaultTool: optional(filledText),
  steps: optional(STEP_OVERRIDES_SHAPE),
  jira: optional(
    objectOf({
      baseUrl: filledText,
      statuses: optional(tableOf(tableOf(filledText))),
    }),
  ),
  github: optional(
    objectOf({
      pollSeconds: optional(wholeNumber),
      reviewCommentPollSeconds: optional(wholeNumber),
      selfReviewMarker: optional(filledText),
      reviewedLabel: optional(filledText),
    }),
  ),
  server: optional(objectOf({ port: optional(wholeNumber) })),
})

const DEFAULT_LINE_TARGET = 300
const DEFAULT_LINE_LIMIT = 400
const TEST_FILE_LINE_WEIGHT = 0.5
/** @type {LineCap["weights"]} */
const DEFAULT_LINE_WEIGHTS = [
  "**/*.test.*",
  "**/*.spec.*",
  "**/tests/**",
  "**/__tests__/**",
  "**/test/**",
  "**/__mocks__/**",
].map((glob) => ({ glob, weight: TEST_FILE_LINE_WEIGHT }))
const DEFAULT_AGENTS_AT_A_TIME = 2
const DEFAULT_QUICK_REVIEW_UNDER = 100
const DEFAULT_ORCHESTRATOR_LEAF_UNDER = 80
const DEFAULT_GITHUB_POLL_SECONDS = 60
const DEFAULT_REVIEW_COMMENT_POLL_SECONDS = 30
const DEFAULT_SERVER_PORT = 4777

/**
 * @param {any} fileContent a settings file of the right shape
 * @returns {Settings}
 */
function applyDefaults(fileContent) {
  return {
    language: fileContent.language ?? "en",
    mainBranch: fileContent.mainBranch ?? "main",
    worktreesFolder: fileContent.worktreesFolder ?? `${LOCAL_FOLDER}/worktrees`,
    branchPatterns: {
      feature: "feature/<ticket>",
      leaf: "<ticket>-<slug>",
      ...fileContent.branchPatterns,
    },
    lineCap: {
      target: DEFAULT_LINE_TARGET,
      limit: DEFAULT_LINE_LIMIT,
      excluded: [],
      weights: DEFAULT_LINE_WEIGHTS,
      ...fileContent.lineCap,
    },
    exclusiveResources: fileContent.exclusiveResources ?? [],
    packages: Object.fromEntries(
      Object.entries(fileContent.packages ?? {}).map(
        ([packageName, packageSettings]) => [
          packageName,
          { setup: [], checks: [], ciJobs: [], ...packageSettings },
        ],
      ),
    ),
    lockfile: fileContent.lockfile ?? null,
    planReview: fileContent.planReview ?? "required",
    agentSlots: { ports: {}, ...fileContent.agentSlots },
    tools: fileContent.tools ?? {},
    defaultTool: fileContent.defaultTool ?? null,
    steps: fileContent.steps ?? {},
    jira: fileContent.jira ? { statuses: {}, ...fileContent.jira } : null,
    github: {
      pollSeconds: DEFAULT_GITHUB_POLL_SECONDS,
      reviewCommentPollSeconds: DEFAULT_REVIEW_COMMENT_POLL_SECONDS,
      selfReviewMarker: "Claude PR Review",
      reviewedLabel: null,
      ...fileContent.github,
    },
    server: { port: DEFAULT_SERVER_PORT, ...fileContent.server },
  }
}

/**
 * What is wrong in settings that have the right shape: what one field says against
 * another, or against the repo's folders.
 * @param {Settings} settings
 * @param {(folder: string) => boolean} isFolderOfRepo says whether a path, from the
 *   repo's root, is a folder there
 */
function listProblemsBetweenFields(settings, isFolderOfRepo) {
  const portNames = Object.keys(settings.agentSlots.ports)
  return [
    ...keepProblems([
      settings.lineCap.target > settings.lineCap.limit &&
        '"lineCap.target" must not be over "lineCap.limit"',
      settings.defaultTool !== null &&
        !Object.hasOwn(settings.tools, settings.defaultTool) &&
        `"defaultTool" must be a key of "tools": ${settings.defaultTool}`,
      ...Object.entries(settings.packages).map(
        ([packageName, packageSettings]) =>
          !isFolderOfRepo(packageSettings.path) &&
          `"packages.${packageName}.path" is not a folder of the repo: ${packageSettings.path}`,
      ),
    ]),
    ...Object.entries(settings.packages).flatMap(
      ([packageName, packageSettings]) =>
        PACKAGE_COMMAND_STEPS.flatMap((commandsField) =>
          packageSettings[commandsField].flatMap((command, commandIndex) =>
            listUnknownPlaceholders(command, portNames).map(
              (placeholder) =>
                `"packages.${packageName}.${commandsField}[${commandIndex}]" uses an unknown placeholder: {${placeholder}}`,
            ),
          ),
        ),
    ),
  ]
}

/**
 * @param {string} settingsText the content of the settings file
 * @param {(folder: string) => boolean} isFolderOfRepo
 * @returns {{ problems: string[], settings: Settings | null }} `settings` is null when
 *   the file's shape is wrong
 */
export function parseSettings(settingsText, isFolderOfRepo) {
  const { problems, content } = checkJsonText(settingsText, SETTINGS_SHAPE)
  if (problems.length) return { problems, settings: null }
  const settings = applyDefaults(content)
  return {
    problems: listProblemsBetweenFields(settings, isFolderOfRepo),
    settings,
  }
}

/**
 * The repo's settings, or the command stops with every problem of the file.
 * @param {string} mainCheckout
 * @returns {Settings}
 */
export function readSettings(mainCheckout) {
  const settingsFile = path.join(mainCheckout, SETTINGS_PATH)
  if (!fs.existsSync(settingsFile))
    throw new CommandFailure(
      `${SETTINGS_PATH} is missing in ${mainCheckout}. Create it: "{}" is enough to start, and docs/settings.md of pr-tree describes every field.`,
      EXIT_CODE_NOT_USABLE,
    )
  const { problems, settings } = parseSettings(
    fs.readFileSync(settingsFile, "utf8"),
    (folder) =>
      fs
        .statSync(path.join(mainCheckout, folder), { throwIfNoEntry: false })
        ?.isDirectory() === true,
  )
  failOnProblems(`${SETTINGS_PATH} is refused`, problems, EXIT_CODE_NOT_USABLE)
  return /** @type {Settings} */ (settings)
}

/**
 * What the developer wants by default for a new plan. A preference never changes a plan
 * that exists, except `standingRules`, which every brief written afterwards carries.
 * @typedef {object} Preferences
 * @property {number} lineTarget the size the developer wants a leaf to stay under, in
 *   added or modified lines
 * @property {number} lineLimit the size above which a leaf must be cut
 * @property {number} agentsAtATime how many agents may work at the same time, on any
 *   plan of the clone. Read each time a leaf is launched, unlike the other preferences:
 *   changed while agents work, it holds for the next launch, and the agents already at
 *   work finish
 * @property {string | null} tool a key of the settings' `tools`; null when neither the
 *   developer nor the repo names one
 * @property {"fr" | "en"} language the language the developer reads the pages in
 * @property {number} quickReviewUnder a PR to review is announced as quick when other
 *   leaves wait for its merge and its diff is under this number of lines
 * @property {number} orchestratorLeafUnder a leaf estimated under this number of lines
 *   may be written by the orchestrator itself, with no agent
 * @property {import("./targetBranches.mjs").TargetsChoice} targets where a new plan sends
 *   its leaves' PRs: "story" (the default) or "sub-task"
 * @property {string[]} standingRules the rules the developer wants every agent to
 *   follow in any repo, one sentence each, in their own words: "A prop says what the
 *   component does, not why its caller wants it." Every brief carries them as they are.
 *   Unlike the other preferences, they reach the briefs of a plan that exists. Default:
 *   none
 */

const PREFERENCES_SHAPE = objectOf({
  lineTarget: optional(wholeNumber),
  lineLimit: optional(wholeNumber),
  agentsAtATime: optional(wholeNumber),
  tool: optional(filledText),
  language: optional(oneOf(PAGE_LANGUAGES)),
  quickReviewUnder: optional(wholeNumber),
  orchestratorLeafUnder: optional(wholeNumber),
  targets: optional(oneOf(TARGETS_CHOICES)),
  standingRules: optional(listOf(filledText)),
})

/**
 * Each preference from the first place that gives it: this clone, then the developer's
 * own file, then the repo's settings, then the built-in default.
 * @param {Partial<Preferences>} clonePreferences
 * @param {Partial<Preferences>} developerPreferences
 * @param {Settings} settings
 * @returns {Preferences}
 */
export function resolvePreferences(
  clonePreferences,
  developerPreferences,
  settings,
) {
  return {
    lineTarget: settings.lineCap.target,
    lineLimit: settings.lineCap.limit,
    agentsAtATime: DEFAULT_AGENTS_AT_A_TIME,
    tool: settings.defaultTool,
    language: settings.language,
    quickReviewUnder: DEFAULT_QUICK_REVIEW_UNDER,
    orchestratorLeafUnder: DEFAULT_ORCHESTRATOR_LEAF_UNDER,
    targets: DEFAULT_TARGETS,
    standingRules: [],
    ...developerPreferences,
    ...clonePreferences,
  }
}

/**
 * What the sizes of a plan say against each other, whether they are the developer's
 * preferences or the settings of a plan that exists.
 * @param {{ lineTarget: number, lineLimit: number }} sizes
 */
export const listPlanSizeProblems = ({ lineTarget, lineLimit }) =>
  keepProblems([
    lineTarget > lineLimit &&
      `the line target (${lineTarget}) is over the line limit (${lineLimit})`,
  ])

/** @param {number} agentsAtATime */
const listAgentsAtATimeProblems = (agentsAtATime) =>
  keepProblems([agentsAtATime === 0 && "agentsAtATime must be at least 1"])

/**
 * What the preferences say against each other or against the settings, once each is
 * taken from the first place that gives it.
 * @param {Preferences} preferences
 * @param {Settings} settings
 */
export const listPreferencesProblems = (preferences, settings) => [
  ...listPlanSizeProblems(preferences),
  ...listAgentsAtATimeProblems(preferences.agentsAtATime),
  ...keepProblems([
    preferences.tool !== null &&
      !Object.hasOwn(settings.tools, preferences.tool) &&
      `the tool "${preferences.tool}" is not a key of "tools" in the settings`,
  ]),
]

/**
 * @param {string} preferencesFile
 * @returns {Partial<Preferences>} {} when the developer wrote no such file
 */
const readPreferencesFile = (preferencesFile) =>
  /** @type {Partial<Preferences> | null} */ (
    readCheckedJsonFile(preferencesFile, PREFERENCES_SHAPE)
  ) ?? {}

/**
 * @param {string} mainCheckout
 * @param {string} homeFolder the developer's home folder
 * @param {Settings} settings
 */
export function readPreferences(mainCheckout, homeFolder, settings) {
  const clonePreferencesFile = path.join(mainCheckout, CLONE_PREFERENCES_PATH)
  const developerPreferencesFile = path.join(
    homeFolder,
    DEVELOPER_PREFERENCES_PATH,
  )
  const preferences = resolvePreferences(
    readPreferencesFile(clonePreferencesFile),
    readPreferencesFile(developerPreferencesFile),
    settings,
  )
  failOnProblems(
    `The developer's preferences are refused (${clonePreferencesFile}, then ${developerPreferencesFile}, then ${SETTINGS_PATH})`,
    listPreferencesProblems(preferences, settings),
    EXIT_CODE_NOT_USABLE,
  )
  return preferences
}

/**
 * How many agents may work at the same time, read each time the state of a plan is
 * computed. Each file must still have the shape of a preferences file, but the other
 * preferences are not judged against each other or the settings: a plan that exists no
 * longer reads them.
 * @param {string} mainCheckout
 * @param {string} homeFolder the developer's home folder
 * @returns {number} from this clone's file, else from the developer's own, else the
 *   built-in default
 */
export function readAgentsAtATime(mainCheckout, homeFolder) {
  const clonePreferencesFile = path.join(mainCheckout, CLONE_PREFERENCES_PATH)
  const developerPreferencesFile = path.join(
    homeFolder,
    DEVELOPER_PREFERENCES_PATH,
  )
  const agentsAtATime =
    readPreferencesFile(clonePreferencesFile).agentsAtATime ??
    readPreferencesFile(developerPreferencesFile).agentsAtATime ??
    DEFAULT_AGENTS_AT_A_TIME
  failOnProblems(
    `The developer's preferences are refused (${clonePreferencesFile}, then ${developerPreferencesFile})`,
    listAgentsAtATimeProblems(agentsAtATime),
    EXIT_CODE_NOT_USABLE,
  )
  return agentsAtATime
}

/**
 * Sets how many agents may work at the same time on any plan of the clone, in this
 * clone's preferences: from the next launch on, and the agents already at work finish.
 * The other preferences of the file stay as they are.
 * @param {string} mainCheckout
 * @param {unknown} agentsAtATime as the command line or the page gives it
 * @returns {number} what was written
 * @throws {CommandFailure} when it is not a whole number from 1
 */
export function writeAgentsAtATime(mainCheckout, agentsAtATime) {
  if (
    !Number.isInteger(agentsAtATime) ||
    /** @type {number} */ (agentsAtATime) < 1
  )
    throw new CommandFailure(
      "The number of agents at a time must be a whole number, 1 or more.",
      EXIT_CODE_NOT_USABLE,
    )
  const clonePreferencesFile = path.join(mainCheckout, CLONE_PREFERENCES_PATH)
  writeJsonFile(clonePreferencesFile, {
    ...readPreferencesFile(clonePreferencesFile),
    agentsAtATime,
  })
  return /** @type {number} */ (agentsAtATime)
}

/**
 * The developer's standing rules, for a command that writes a brief of a plan that
 * exists: what the other preferences say is not judged, since such a plan no longer
 * reads them.
 * @param {string} mainCheckout
 * @param {string} homeFolder the developer's home folder
 * @returns {string[]} from this clone's file, else from the developer's own; none when
 *   neither gives any
 */
export const readStandingRules = (mainCheckout, homeFolder) =>
  readPreferencesFile(path.join(mainCheckout, CLONE_PREFERENCES_PATH))
    .standingRules ??
  readPreferencesFile(path.join(homeFolder, DEVELOPER_PREFERENCES_PATH))
    .standingRules ??
  []

/**
 * @param {string} mainCheckout
 * @returns {string[]} the ids of the steps the repo gives a prompt for
 */
export function listStepsWithPrompt(mainCheckout) {
  const promptsFolder = path.join(mainCheckout, PROMPTS_FOLDER)
  return fs.existsSync(promptsFolder)
    ? fs
        .readdirSync(promptsFolder)
        .filter((file) => file.endsWith(".md"))
        .map((file) => path.basename(file, ".md"))
    : []
}
