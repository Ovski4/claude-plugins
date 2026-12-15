// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import {
  listPreferencesProblems,
  parseSettings,
  readAgentsAtATime,
  writeAgentsAtATime,
  readStandingRules,
  resolvePreferences,
} from "../scripts/lib/settings.mjs"

const FOLDERS_OF_REPO = ["services/frontend", "services/backend-client"]
/** @param {string} folder */
const isFolderOfRepo = (folder) => FOLDERS_OF_REPO.includes(folder)

test("an empty settings file gives every default", () => {
  assert.deepEqual(parseSettings("{}", isFolderOfRepo), {
    problems: [],
    settings: {
      language: "en",
      mainBranch: "main",
      worktreesFolder: ".pr-tree/local/worktrees",
      branchPatterns: { feature: "feature/<ticket>", leaf: "<ticket>-<slug>" },
      lineCap: {
        target: 300,
        limit: 400,
        excluded: [],
        weights: [
          { glob: "**/*.test.*", weight: 0.5 },
          { glob: "**/*.spec.*", weight: 0.5 },
          { glob: "**/tests/**", weight: 0.5 },
          { glob: "**/__tests__/**", weight: 0.5 },
          { glob: "**/test/**", weight: 0.5 },
          { glob: "**/__mocks__/**", weight: 0.5 },
        ],
      },
      exclusiveResources: [],
      packages: {},
      lockfile: null,
      planReview: "required",
      agentSlots: { ports: {} },
      tools: {},
      defaultTool: null,
      steps: {},
      jira: null,
      github: {
        pollSeconds: 60,
        reviewCommentPollSeconds: 30,
        selfReviewMarker: "Claude PR Review",
        reviewedLabel: null,
      },
      server: { port: 4777 },
    },
  })
})

test("what the repo sets replaces the default, field by field", () => {
  const { problems, settings } = parseSettings(
    JSON.stringify({
      language: "fr",
      worktreesFolder: ".claude/worktrees",
      branchPatterns: { leaf: "<ticket>/<slug>" },
      lineCap: {
        limit: 500,
        excluded: ["**/*.css"],
        weights: [{ glob: "e2e/**", weight: 0.25 }],
      },
      packages: {
        frontend: {
          path: "services/frontend",
          setup: ["pnpm install", "cp {mainCheckout}/next-env.d.ts ."],
          checks: [
            "pnpm --filter {package} exec vitest run {testFiles}",
            "pnpm exec oxlint {files}",
            "PORT={port.storybook} SLOT={slot} HOME=${HOME} pnpm test-storybook",
          ],
          ciJobs: ["lint", "test"],
        },
        "backend-client": { path: "services/backend-client" },
      },
      lockfile: "pnpm-lock.yaml",
      agentSlots: { ports: { storybook: 6008 } },
      tools: {
        "claude-code": {
          label: "Claude Code",
          models: { orchestrator: "opus", agent: "sonnet", review: "opus" },
          steps: { simplify: "/simplify", review: "/code-review medium" },
          openPr: "navixis-create-and-review-pr",
        },
      },
      defaultTool: "claude-code",
      steps: {
        "captures-pr": { enabled: false },
        code: {
          enabled: true,
          commitPattern: "^\\w+\\(\\w+\\): .+ \\| NC-\\d+$",
          forbiddenTrailers: ["Co-Authored-By"],
        },
        review: { byOrchestrator: false, label: { fr: "Relecture" } },
        pr: { selfReview: "off" },
      },
      jira: { baseUrl: "https://example.atlassian.net" },
      github: { pollSeconds: 90, reviewCommentPollSeconds: 15 },
    }),
    isFolderOfRepo,
  )
  assert.deepEqual(problems, [])
  assert.deepEqual(settings?.branchPatterns, {
    feature: "feature/<ticket>",
    leaf: "<ticket>/<slug>",
  })
  assert.deepEqual(settings?.lineCap, {
    target: 300,
    limit: 500,
    excluded: ["**/*.css"],
    weights: [{ glob: "e2e/**", weight: 0.25 }],
  })
  assert.deepEqual(settings?.packages["backend-client"], {
    path: "services/backend-client",
    setup: [],
    checks: [],
    ciJobs: [],
  })
  assert.deepEqual(settings?.jira, {
    baseUrl: "https://example.atlassian.net",
    statuses: {},
  })
  assert.deepEqual(settings?.github, {
    pollSeconds: 90,
    reviewCommentPollSeconds: 15,
    selfReviewMarker: "Claude PR Review",
    reviewedLabel: null,
  })
  assert.equal(settings?.language, "fr")
})

test("a settings file of the wrong shape lists every problem and gives no settings", () => {
  assert.deepEqual(
    parseSettings(
      JSON.stringify({
        langage: "fr",
        planReview: "sometimes",
        lineCap: {
          weights: [{ glob: "**/*.test.*", weight: 2 }, { glob: "" }],
        },
        packages: { frontend: { setup: "pnpm install" } },
        tools: { codex: { label: "Codex" } },
        steps: {
          // A pattern no commit subject could be tested against.
          code: { enabled: false, commitPattern: "^(feat|fix\\(" },
          merged: { enabled: false },
          checks: { enabled: "no" },
          lint: {},
        },
      }),
      isFolderOfRepo,
    ),
    {
      problems: [
        '"langage" is not a known field',
        '"lineCap.weights[0].weight" must be a number from 0 to 1',
        '"lineCap.weights[1].glob" must be a non-empty text',
        '"lineCap.weights[1].weight" is missing',
        '"packages.frontend.path" is missing',
        '"packages.frontend.setup" must be a list',
        '"planReview" must be one of required, optional, off',
        '"tools.codex.steps" is missing',
        '"steps.lint" is not a known field',
        '"steps.code.enabled" cannot be turned off: the tree relies on this step',
        '"steps.code.commitPattern" must be a regular expression',
        '"steps.checks.enabled" must be true or false',
        '"steps.merged.enabled" cannot be turned off: the tree relies on this step',
      ],
      settings: null,
    },
  )
})

test("settings of the right shape are checked field against field, and against the repo's folders", () => {
  assert.deepEqual(
    parseSettings(
      JSON.stringify({
        lineCap: { target: 500 },
        defaultTool: "codex",
        agentSlots: { ports: { storybook: 6008 } },
        packages: {
          frontend: {
            path: "services/front",
            setup: ["pnpm install --dir {worktree}"],
            checks: ["pnpm test", "PORT={port.vite} pnpm e2e {files} {tests}"],
          },
        },
      }),
      isFolderOfRepo,
    ).problems,
    [
      '"lineCap.target" must not be over "lineCap.limit"',
      '"defaultTool" must be a key of "tools": codex',
      '"packages.frontend.path" is not a folder of the repo: services/front',
      '"packages.frontend.setup[0]" uses an unknown placeholder: {worktree}',
      '"packages.frontend.checks[1]" uses an unknown placeholder: {port.vite}',
      '"packages.frontend.checks[1]" uses an unknown placeholder: {tests}',
    ],
  )
})

test("a preference comes from this clone, then the developer, then the repo, then the default", () => {
  const { settings } = parseSettings(
    JSON.stringify({
      language: "fr",
      lineCap: { target: 250 },
      tools: { "claude-code": { steps: {} } },
      defaultTool: "claude-code",
    }),
    isFolderOfRepo,
  )
  assert.ok(settings)
  assert.deepEqual(resolvePreferences({}, {}, settings), {
    lineTarget: 250,
    lineLimit: 400,
    agentsAtATime: 2,
    tool: "claude-code",
    language: "fr",
    quickReviewUnder: 100,
    orchestratorLeafUnder: 80,
    targets: "story",
    standingRules: [],
  })
  assert.deepEqual(
    resolvePreferences(
      { agentsAtATime: 1, orchestratorLeafUnder: 60, targets: "sub-task" },
      {
        agentsAtATime: 3,
        lineTarget: 200,
        language: "en",
        quickReviewUnder: 120,
        standingRules: ["A prop says what the component does."],
      },
      settings,
    ),
    {
      lineTarget: 200,
      lineLimit: 400,
      agentsAtATime: 1,
      tool: "claude-code",
      language: "en",
      quickReviewUnder: 120,
      orchestratorLeafUnder: 60,
      targets: "sub-task",
      standingRules: ["A prop says what the component does."],
    },
  )
})

test("preferences that contradict each other or the settings are problems", () => {
  const { settings } = parseSettings(
    JSON.stringify({ tools: { "claude-code": { steps: {} } } }),
    isFolderOfRepo,
  )
  assert.ok(settings)
  const preferences = resolvePreferences({}, {}, settings)
  assert.deepEqual(listPreferencesProblems(preferences, settings), [])
  assert.deepEqual(
    listPreferencesProblems(
      { ...preferences, tool: "claude-code", agentsAtATime: 1 },
      settings,
    ),
    [],
  )
  assert.deepEqual(
    listPreferencesProblems(
      { ...preferences, lineTarget: 500, agentsAtATime: 0, tool: "cursor" },
      settings,
    ),
    [
      "the line target (500) is over the line limit (400)",
      "agentsAtATime must be at least 1",
      'the tool "cursor" is not a key of "tools" in the settings',
    ],
  )
})

test("the standing rules come from the clone's preferences, else from the developer's, whatever the other preferences say", (testContext) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-rules-"))
  testContext.after(() => fs.rmSync(folder, { recursive: true }))
  const mainCheckout = path.join(folder, "repo")
  const homeFolder = path.join(folder, "home")
  /**
   * @param {string} file
   * @param {object} preferences
   */
  const writePreferences = (file, preferences) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(preferences))
  }
  assert.deepEqual(readStandingRules(mainCheckout, homeFolder), [])
  // A tool the settings do not know would refuse these preferences for a new plan.
  writePreferences(path.join(homeFolder, ".config/pr-tree/preferences.json"), {
    tool: "another-tool",
    standingRules: ["A name makes its line understandable on its own."],
  })
  assert.deepEqual(readStandingRules(mainCheckout, homeFolder), [
    "A name makes its line understandable on its own.",
  ])
  writePreferences(path.join(mainCheckout, ".pr-tree/local/preferences.json"), {
    standingRules: [],
  })
  assert.deepEqual(readStandingRules(mainCheckout, homeFolder), [])
})

test("the number of agents at a time comes from the clone's preferences, else from the developer's, whatever the other preferences say", (testContext) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-agents-"))
  testContext.after(() => fs.rmSync(folder, { recursive: true }))
  const mainCheckout = path.join(folder, "repo")
  const homeFolder = path.join(folder, "home")
  /**
   * @param {string} file
   * @param {object} preferences
   */
  const writePreferences = (file, preferences) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(preferences))
  }
  const clonePreferencesFile = path.join(
    mainCheckout,
    ".pr-tree/local/preferences.json",
  )
  assert.equal(readAgentsAtATime(mainCheckout, homeFolder), 2)
  writePreferences(path.join(homeFolder, ".config/pr-tree/preferences.json"), {
    tool: "another-tool",
    agentsAtATime: 5,
  })
  assert.equal(readAgentsAtATime(mainCheckout, homeFolder), 5)
  writePreferences(clonePreferencesFile, { agentsAtATime: 3 })
  assert.equal(readAgentsAtATime(mainCheckout, homeFolder), 3)
  writePreferences(clonePreferencesFile, { agentsAtATime: 0 })
  assert.throws(() => readAgentsAtATime(mainCheckout, homeFolder), {
    message: `The developer's preferences are refused (${clonePreferencesFile}, then ${path.join(homeFolder, ".config/pr-tree/preferences.json")}):\n- agentsAtATime must be at least 1`,
  })
})

test("the number of agents at a time is written in the clone's preferences, beside the others, and only as a whole number from 1", (testContext) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-agents-"))
  testContext.after(() => fs.rmSync(folder, { recursive: true }))
  const mainCheckout = path.join(folder, "repo")
  const clonePreferencesFile = path.join(
    mainCheckout,
    ".pr-tree/local/preferences.json",
  )
  fs.mkdirSync(path.dirname(clonePreferencesFile), { recursive: true })
  fs.writeFileSync(
    clonePreferencesFile,
    JSON.stringify({ lineTarget: 250, agentsAtATime: 2 }),
  )
  assert.equal(writeAgentsAtATime(mainCheckout, 5), 5)
  assert.deepEqual(JSON.parse(fs.readFileSync(clonePreferencesFile, "utf8")), {
    lineTarget: 250,
    agentsAtATime: 5,
  })
  for (const refused of [0, 2.5, "3", undefined])
    assert.throws(() => writeAgentsAtATime(mainCheckout, refused), {
      message:
        "The number of agents at a time must be a whole number, 1 or more.",
    })
  assert.equal(readAgentsAtATime(mainCheckout, path.join(folder, "home")), 5)
})
