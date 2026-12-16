// @ts-check
// The pr-tree command run as a process: how it is called, how it stops, and where it
// finds the repo's settings and the developer's preferences.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { createTemporaryRepo } from "./support/temporaryRepo.mjs"

test("a command that does not exist, or is called wrongly, stops with code 2 and says how to call it", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  const unknown = repo.runPrTree("", "sing")
  assert.equal(unknown.exitCode, 2)
  assert.match(
    unknown.errorOutput,
    /^Unknown command\. The commands are:\n {2}pr-tree init\n {2}pr-tree settings check\n/,
  )
  for (const words of [
    ["settings", "check", "now"],
    ["settings", "check", "--json"],
  ])
    assert.deepEqual(repo.runPrTree("", ...words), {
      exitCode: 2,
      output: "",
      errorOutput: "Usage: pr-tree settings check\n",
    })
})

test("settings check reads the main checkout's settings from any folder, and the preferences of the clone and of the developer", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  repo.write("services/frontend/package.json", "{}")
  repo.write(".pr-tree/settings.json", {
    packages: { frontend: { path: "services/frontend" } },
  })
  repo.commitAll("", "chore: settings")
  assert.deepEqual(repo.runPrTree("services/frontend", "settings", "check"), {
    exitCode: 0,
    output: `.pr-tree/settings.json of ${repo.root} has no problem.\nPackages: frontend\nA new plan would start with: line target 300, line limit 400, tool not chosen, pages in en, a review called quick under 100 lines, a leaf left to the orchestrator under 80 estimated lines.\nAt most 2 agent(s) work at the same time, on any plan of this clone.\nEvery brief carries 0 standing rule(s) of the developer.\n`,
    errorOutput: "",
  })

  repo.write(".pr-tree/settings.json", {
    tools: { "claude-code": { steps: {} } },
    defaultTool: "claude-code",
  })
  repo.write(".pr-tree/local/preferences.json", { agentsAtATime: 1 })
  repo.write(path.join(repo.homeFolder, ".config/pr-tree/preferences.json"), {
    agentsAtATime: 3,
    lineTarget: 250,
    language: "fr",
    standingRules: ["A name makes its line understandable on its own."],
  })
  // A worktree holds its own copy of the versioned settings: the main checkout's count.
  repo.git("", "worktree", "add", "--quiet", "../worktree", "-b", "NC-1-leaf")
  assert.equal(
    repo.runPrTree("../worktree", "settings", "check").output,
    `.pr-tree/settings.json of ${repo.root} has no problem.\nPackages: none yet: a leaf needs one, with its setup and check commands\nA new plan would start with: line target 250, line limit 400, tool claude-code, pages in fr, a review called quick under 100 lines, a leaf left to the orchestrator under 80 estimated lines.\nAt most 1 agent(s) work at the same time, on any plan of this clone.\nEvery brief carries 1 standing rule(s) of the developer.\n`,
  )
})

test("settings that cannot be used stop every command with code 2 and every reason", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  assert.deepEqual(repo.runPrTree("", "settings", "check"), {
    exitCode: 2,
    output: "",
    errorOutput: `.pr-tree/settings.json is missing in ${repo.root}. Create it: "{}" is enough to start, and docs/settings.md of pr-tree describes every field.\n`,
  })

  repo.write(".pr-tree/settings.json", {})
  assert.deepEqual(repo.runPrTree("", "status", "NC-1499"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'No plan for the story "NC-1499". Stories with a plan: none.\n',
  })

  repo.write(".pr-tree/settings.json", { language: "de", mainBranch: "" })
  assert.deepEqual(repo.runPrTree("", "settings", "check"), {
    exitCode: 2,
    output: "",
    errorOutput:
      '.pr-tree/settings.json is refused:\n- "language" must be one of fr, en\n- "mainBranch" must be a non-empty text\n',
  })

  repo.write(".pr-tree/settings.json", {})
  repo.write(".pr-tree/local/preferences.json", { lineTarget: 500 })
  assert.deepEqual(repo.runPrTree("", "settings", "check"), {
    exitCode: 2,
    output: "",
    errorOutput: `The developer's preferences are refused (${repo.root}/.pr-tree/local/preferences.json, then ${repo.homeFolder}/.config/pr-tree/preferences.json, then .pr-tree/settings.json):\n- the line target (500) is over the line limit (400)\n`,
  })
  repo.write(".pr-tree/local/preferences.json", { lineTarget: "small" })
  assert.deepEqual(repo.runPrTree("", "settings", "check"), {
    exitCode: 2,
    output: "",
    errorOutput: `${repo.root}/.pr-tree/local/preferences.json is refused:\n- "lineTarget" must be a whole number\n`,
  })
})

test("outside a Git repository the command stops with code 2; an error nobody planned stops it with code 1", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  const folderOutsideAnyRepo = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-no-repo-")),
  )
  testContext.after(() => fs.rmSync(folderOutsideAnyRepo, { recursive: true }))
  assert.deepEqual(repo.runPrTree(folderOutsideAnyRepo, "settings", "check"), {
    exitCode: 2,
    output: "",
    errorOutput: `${folderOutsideAnyRepo} is not inside a Git repository: run pr-tree from the repo or from one of its worktrees.\n`,
  })

  fs.mkdirSync(path.join(repo.root, ".pr-tree/settings.json"), {
    recursive: true,
  })
  const unexpected = repo.runPrTree("", "settings", "check")
  assert.equal(unexpected.exitCode, 1)
  assert.match(unexpected.errorOutput, /^Error: EISDIR/)
})

test("init writes the settings and the fixed brief a repo starts from, keeps what exists, and leaves the plans out of Git", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  fs.writeFileSync(path.join(repo.root, ".gitignore"), "node_modules")
  const excludeFile = path.join(repo.root, ".git/info/exclude")
  fs.writeFileSync(excludeFile, "*.tmp")
  assert.deepEqual(repo.runPrTree("", "init"), {
    exitCode: 0,
    output:
      "written: .pr-tree/settings.json\nwritten: .pr-tree/brief-fixed.md\nwritten: .git/info/exclude, which leaves .pr-tree/local/ out of Git in this clone\nNext: declare each package of the repo in .pr-tree/settings.json, with its setup and check commands; write the repo's own rules in .pr-tree/brief-fixed.md; then run pr-tree settings check.\n",
    errorOutput: "",
  })
  // The tracked .gitignore is left as it was.
  assert.equal(
    fs.readFileSync(path.join(repo.root, ".gitignore"), "utf8"),
    "node_modules",
  )
  assert.equal(fs.readFileSync(excludeFile, "utf8"), "*.tmp\n.pr-tree/local/\n")
  assert.deepEqual(
    JSON.parse(
      fs.readFileSync(path.join(repo.root, ".pr-tree/settings.json"), "utf8"),
    ).tools["claude-code"].models,
    { orchestrator: "opus", agent: "sonnet", review: "opus" },
  )
  assert.equal(fs.existsSync(path.join(repo.root, ".pr-tree/prompts")), true)
  // What init wrote is usable as it is.
  assert.match(
    repo.runPrTree("", "settings", "check").output,
    /has no problem\.\nPackages: none yet.*tool claude-code, /s,
  )

  // A second run changes nothing, neither do the repo's own edits.
  repo.write(".pr-tree/brief-fixed.md", "Our rules.\n{steps}\n{team}\n")
  assert.match(
    repo.runPrTree("", "init").output,
    /^kept: \.pr-tree\/settings\.json\nkept: \.pr-tree\/brief-fixed\.md\nkept: \.pr-tree\/local\/ is already out of Git\n/,
  )
  assert.deepEqual(repo.runPrTree("", "settings", "check"), {
    exitCode: 2,
    output: "",
    errorOutput:
      ".pr-tree/brief-fixed.md is refused:\n- the slot {where} is missing\n- the slot {context} is missing\n- the slot {leaf} is missing\n- the slot {standingRules} is missing: add it under a title of its own, as the default text does (templates/brief-fixed.md of pr-tree)\n- the slot {gate} is missing\n- the slot {authorization} is missing\n- the slot {forbidden} is missing\n- the slot {whenInDoubt} is missing\n- the slot {reportFormat} is missing\n- {team} is a slot nothing fills\n",
  })

  // A clone without an exclude file gets one.
  fs.rmSync(path.dirname(excludeFile), { recursive: true })
  repo.runPrTree("", "init")
  assert.equal(fs.readFileSync(excludeFile, "utf8"), ".pr-tree/local/\n")
})

test("agents sets how many agents may work at the same time on any plan of the clone", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  assert.deepEqual(repo.runPrTree("", "agents", "4"), {
    exitCode: 0,
    output:
      "At most 4 agent(s) work at the same time on any plan of this clone, from the next launch on: the agents already at work finish.\n",
    errorOutput: "",
  })
  assert.deepEqual(
    JSON.parse(
      fs.readFileSync(
        path.join(repo.root, ".pr-tree/local/preferences.json"),
        "utf8",
      ),
    ),
    { agentsAtATime: 4 },
  )
  for (const refused of ["0", "two", "1e1"])
    assert.deepEqual(repo.runPrTree("", "agents", refused), {
      exitCode: 2,
      output: "",
      errorOutput:
        "The number of agents at a time must be a whole number, 1 or more.\n",
    })
})
