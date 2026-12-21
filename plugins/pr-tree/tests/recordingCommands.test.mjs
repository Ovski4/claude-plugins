// @ts-check
// The commands that record an agent's steps, run as processes from the leaf's worktree:
// run, step, capture before.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { readBeforeCaptures } from "../scripts/lib/captures.mjs"
import { readRuns } from "../scripts/lib/runs.mjs"
import {
  createRepoWithLaunchedLeaf,
  LEAF_BASE,
} from "./support/launchedLeaf.mjs"
import { ISO_TIME } from "./support/temporaryRepo.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

/**
 * The lines of runs.jsonl, loosely typed: each test knows which kind it recorded.
 * @param {string} leafFolder
 * @returns {any[]}
 */
const readRecordedRuns = (leafFolder) => readRuns(leafFolder)

test("run setup runs the package's commands from the worktree's root and records the run", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(testContext)
  const head = repo.git(worktree, "rev-parse", "HEAD")
  assert.deepEqual(readRecordedRuns(leafFolder), [])
  assert.equal(readBeforeCaptures(leafFolder), null)
  assert.deepEqual(
    repo.runPrTree(path.join(worktree, "services"), "run", "setup"),
    {
      exitCode: 0,
      output: `$ echo installed > setup.log\nsetup recorded on ${head.slice(0, 9)}: 1 command(s) passed, 0 skipped.\n`,
      errorOutput: "",
    },
  )
  assert.equal(
    fs.readFileSync(path.join(worktree, "setup.log"), "utf8"),
    "installed\n",
  )
  const [run] = readRecordedRuns(leafFolder)
  assert.match(run.startedAt, ISO_TIME)
  assert.match(run.endedAt, ISO_TIME)
  assert.equal(typeof run.commands[0].seconds, "number")
  assert.deepEqual(
    {
      ...run,
      startedAt: "",
      endedAt: "",
      commands: [{ ...run.commands[0], seconds: 0 }],
    },
    {
      kind: "command",
      step: "setup",
      startedAt: "",
      endedAt: "",
      head,
      commands: [
        {
          command: "echo installed > setup.log",
          exitCode: 0,
          skipped: false,
          seconds: 0,
        },
      ],
    },
  )
})

test("run checks gives {testFiles} the test file that names a changed helper by its path", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext, {
    settings: {
      packages: {
        frontend: {
          path: "services/frontend",
          checks: ["echo {testFiles} > testFiles.log"],
        },
      },
    },
  })
  const source = path.join(worktree, "services/frontend/src")
  // The leaf's target branch holds the helper and the test file that loads it.
  repo.write(path.join(source, "weekCases.ts"), "export const days = 7\n")
  repo.write(path.join(source, "week.test.tsx"), 'import "./weekCases"\n')
  repo.git(
    worktree,
    "branch",
    "--force",
    LEAF_BASE,
    repo.commitAll(worktree, "test(frontend): week cases | NC-1520"),
  )

  repo.write(path.join(source, "weekCases.ts"), "export const days = 5\n")
  repo.commitAll(worktree, "feat(frontend): working days only | NC-1520")
  assert.equal(repo.runPrTree(worktree, "run", "checks").exitCode, 0)
  assert.equal(
    fs.readFileSync(path.join(worktree, "testFiles.log"), "utf8"),
    "services/frontend/src/week.test.tsx\n",
  )
})

test("run checks fills the placeholders, skips a command whose files are none, and stops at the first failure", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(
    testContext,
    {
      settings: {
        agentSlots: { ports: { storybook: 6008 } },
        packages: {
          frontend: {
            path: "services/frontend",
            checks: [
              "test ! -f services/frontend/src/broken.ts",
              "ls {files} > files.log",
              "echo {testFiles} {mainCheckout} {package} {slot} {port.storybook} > placeholders.log",
            ],
          },
        },
      },
    },
  )
  const skippedRun = repo.runPrTree(worktree, "run", "checks")
  assert.equal(skippedRun.exitCode, 0)
  assert.match(
    skippedRun.output,
    /^\$ test ! -f services\/frontend\/src\/broken\.ts\n- skipped: ls \{files\} > files\.log \(\{files\} resolves to nothing\)\n- skipped: echo .* \(\{testFiles\} resolves to nothing\)\nchecks recorded on \w{9}: 1 command\(s\) passed, 2 skipped\. A commit made after this run makes it stale: run it again before pr-tree gate\.\n$/,
  )
  assert.deepEqual(readRecordedRuns(leafFolder)[0].commands[1], {
    command: "ls {files} > files.log",
    exitCode: null,
    skipped: true,
    seconds: 0,
  })

  const source = path.join(worktree, "services/frontend/src")
  repo.write(path.join(source, "dayTimeline.tsx"), "export const hours = 12\n")
  repo.write(path.join(source, "dayTimeline.test.tsx"), "test\n")
  repo.write(path.join(source, "week.css"), "")
  fs.rmSync(path.join(source, "week.css"))
  repo.commitAll(worktree, "feat(frontend): compact day timeline | NC-1520")
  assert.equal(repo.runPrTree(worktree, "run", "checks").exitCode, 0)
  assert.equal(
    fs.readFileSync(path.join(worktree, "files.log"), "utf8"),
    "services/frontend/src/dayTimeline.test.tsx\nservices/frontend/src/dayTimeline.tsx\n",
  )
  assert.equal(
    fs.readFileSync(path.join(worktree, "placeholders.log"), "utf8"),
    `services/frontend/src/dayTimeline.test.tsx ${repo.root} frontend 1 6009\n`,
  )

  // An edit that is not committed is not what the recorded commit holds.
  repo.write(path.join(source, "dayTimeline.tsx"), "export const hours = 6\n")
  assert.deepEqual(repo.runPrTree(worktree, "run", "checks"), {
    exitCode: 2,
    output: "",
    errorOutput:
      "A tracked file holds an edit that is not committed. A run of checks is recorded for the commit the worktree is on, so it must run on what that commit holds: commit the edit or discard it, then run pr-tree run checks again.\n",
  })
  repo.git(worktree, "checkout", "--quiet", ".")

  repo.write(path.join(source, "broken.ts"), "oops\n")
  const head = repo.commitAll(worktree, "feat(frontend): break it | NC-1520")
  assert.deepEqual(repo.runPrTree(worktree, "run", "checks"), {
    exitCode: 4,
    output: "$ test ! -f services/frontend/src/broken.ts\n",
    errorOutput:
      'checks failed and was recorded: "test ! -f services/frontend/src/broken.ts" ended with code 1. Fix it, then run pr-tree run checks again.\n',
  })
  const failedRun = readRecordedRuns(leafFolder)[2]
  assert.equal(failedRun.head, head)
  assert.deepEqual(
    failedRun.commands.map(
      (/** @type {{ exitCode: number }} */ { exitCode }) => exitCode,
    ),
    [1],
  )
})

test("run checks runs the checks of each package the leaf changed a file of, on that package's own files", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext, {
    settings: {
      packages: {
        frontend: {
          path: "services/frontend",
          checks: ["echo {package}: {files} >> checks.log"],
        },
        pure: {
          path: "packages/pure",
          checks: ["echo {package}: {files} >> checks.log"],
        },
        node: {
          path: "packages/node",
          checks: ["echo {package}: {files} >> checks.log"],
        },
      },
    },
  })
  for (const packageFolder of ["packages/pure", "packages/node"])
    fs.mkdirSync(path.join(repo.root, packageFolder), { recursive: true })
  repo.write(
    path.join(worktree, "services/frontend/src/dayTimeline.tsx"),
    "export const hours = 12\n",
  )
  repo.write(
    path.join(worktree, "packages/pure/src/hours.ts"),
    "export const HOURS = 12\n",
  )
  repo.write(path.join(worktree, "docs/map.md"), "# Map\n")
  repo.commitAll(worktree, "feat(frontend): hours from pure | NC-1520")

  assert.equal(repo.runPrTree(worktree, "run", "checks").exitCode, 0)
  // The leaf's package first, with the file no package holds; "node", which the leaf
  // did not touch, runs nothing.
  assert.deepEqual(
    fs
      .readFileSync(path.join(worktree, "checks.log"), "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split(" ").sort().join(" ")),
    [
      "docs/map.md frontend: services/frontend/src/dayTimeline.tsx",
      "packages/pure/src/hours.ts pure:",
    ],
  )
})

test("run is refused for anything but setup, checks and smoke and for a package the settings do not declare, and says when a command was killed", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext, {
    plan: buildPlan({ leaves: [buildLeaf({ package: "backend-client" })] }),
  })
  assert.deepEqual(repo.runPrTree(worktree, "run", "lint"), {
    exitCode: 2,
    output: "",
    errorOutput: "Usage: pr-tree run <setup|checks|smoke>\n",
  })
  assert.deepEqual(repo.runPrTree(worktree, "run", "setup"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'The leaf 4.2 is of the package "backend-client", which the settings do not declare. Packages: frontend.\n',
  })
  repo.write(".pr-tree/settings.json", {
    packages: {
      "backend-client": { path: "services", setup: ["kill -KILL $$"] },
    },
  })
  assert.deepEqual(repo.runPrTree(worktree, "run", "setup"), {
    exitCode: 4,
    output: "$ kill -KILL $$\n",
    errorOutput:
      'setup failed and was recorded: "kill -KILL $$" was stopped before it ended. Fix it, then run pr-tree run setup again.\n',
  })
  repo.write(".pr-tree/settings.json", {})
  assert.equal(
    repo.runPrTree(worktree, "run", "setup").errorOutput,
    'The leaf 4.2 is of the package "backend-client", which the settings do not declare. Packages: none.\n',
  )
})

test("run smoke runs the command the plan gives for the leaf, on what the last commit holds, and is refused for a leaf without one", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(testContext)
  const smokeRun = repo.runPrTree(worktree, "run", "smoke")
  assert.equal(smokeRun.exitCode, 0)
  assert.match(
    smokeRun.output,
    /^\$ test -f services\/frontend\/src\/dayTimeline\.tsx\nsmoke recorded on \w{9}: 1 command\(s\) passed, 0 skipped\. A commit made after this run makes it stale: run it again before pr-tree gate\.\n$/,
  )
  assert.equal(readRecordedRuns(leafFolder)[0].step, "smoke")

  repo.write(
    path.join(worktree, "services/frontend/src/dayTimeline.tsx"),
    "export const hours = 6\n",
  )
  assert.deepEqual(repo.runPrTree(worktree, "run", "smoke"), {
    exitCode: 2,
    output: "",
    errorOutput:
      "A tracked file holds an edit that is not committed. A run of smoke is recorded for the commit the worktree is on, so it must run on what that commit holds: commit the edit or discard it, then run pr-tree run smoke again.\n",
  })

  const withoutSmokeCommand = createRepoWithLaunchedLeaf(testContext, {
    plan: buildPlan({ leaves: [buildLeaf({ smokeRun: undefined })] }),
  })
  assert.deepEqual(
    withoutSmokeCommand.repo.runPrTree(
      withoutSmokeCommand.worktree,
      "run",
      "smoke",
    ),
    {
      exitCode: 2,
      output: "",
      errorOutput:
        "The plan gives no smoke command for the leaf 4.2: it has no smoke step.\n",
    },
  )

  // A placeholder nothing replaces would run as the text "undefined".
  const withUnknownPlaceholder = createRepoWithLaunchedLeaf(testContext, {
    plan: buildPlan({
      leaves: [buildLeaf({ smokeRun: "curl localhost:{port.api}/{id}" })],
    }),
  })
  assert.deepEqual(
    withUnknownPlaceholder.repo.runPrTree(
      withUnknownPlaceholder.worktree,
      "run",
      "smoke",
    ),
    {
      exitCode: 2,
      output: "",
      errorOutput:
        'The smoke command of the leaf 4.2 has a placeholder nothing replaces: {port.api}, {id}. The plan must be corrected: "curl localhost:{port.api}/{id}".\n',
    },
  )

  repo.write(".pr-tree/settings.json", {
    packages: { frontend: { path: "services/frontend" } },
    steps: { smoke: { enabled: false }, checks: { enabled: false } },
  })
  repo.git(worktree, "checkout", "--quiet", ".")
  assert.deepEqual(
    [
      repo.runPrTree(worktree, "run", "smoke").errorOutput,
      repo.runPrTree(worktree, "run", "checks").errorOutput,
    ],
    [
      'The settings turn the step "smoke" off: the leaf 4.2 has nothing to run for it.\n',
      'The settings turn the step "checks" off: the leaf 4.2 has nothing to run for it.\n',
    ],
  )
})

test("step records the start of a step the agent does and a file proves, and refuses any other", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(
    testContext,
    {
      settings: { steps: { simplify: { enabled: false } } },
    },
  )
  assert.deepEqual(repo.runPrTree(worktree, "step", "review", "start"), {
    exitCode: 0,
    output: "Start of review recorded for the leaf 4.2.\n",
    errorOutput: "",
  })
  const [marker] = readRecordedRuns(leafFolder)
  assert.match(marker.at, ISO_TIME)
  assert.deepEqual(
    { ...marker, at: "" },
    {
      kind: "marker",
      step: "review",
      mark: "start",
      at: "",
      head: repo.git(worktree, "rev-parse", "HEAD"),
    },
  )
  assert.deepEqual(repo.runPrTree(worktree, "step", "review", "end"), {
    exitCode: 2,
    output: "",
    errorOutput: "Usage: pr-tree step <step id> start\n",
  })
  assert.equal(repo.runPrTree(worktree, "step", "merged", "start").exitCode, 2)
  assert.deepEqual(repo.runPrTree(worktree, "step", "simplify", "start"), {
    exitCode: 2,
    output: "",
    errorOutput:
      '"simplify" is not a step the agent of the leaf 4.2 marks the start of. Those are: captures-before, review, report.\n',
  })
})

test("capture before copies the images into the leaf's folder with their hash, and replaces an earlier set", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(testContext)
  const captures = path.join(path.dirname(repo.root), "captures")
  repo.write(path.join(captures, "week.png"), "week before")
  repo.write(path.join(captures, "notes.txt"), "not an image")
  repo.write(path.join(captures, "mobile/day.PNG"), "day before")
  repo.write(path.join(worktree, "stray.jpg"), "stray")
  assert.equal(
    repo.runPrTree(worktree, "capture", "before", "stray.jpg").exitCode,
    0,
  )

  assert.deepEqual(repo.runPrTree(worktree, "capture", "before", captures), {
    exitCode: 0,
    output:
      '2 "before" capture(s) registered for the leaf 4.2, taken before its first changed file: day.PNG, week.png.\n',
    errorOutput: "",
  })
  const capturesFolder = path.join(leafFolder, "captures/before")
  // Registered again from the folder they were copied to, they are still there.
  assert.equal(
    repo.runPrTree(worktree, "capture", "before", capturesFolder).exitCode,
    0,
  )
  assert.deepEqual(fs.readdirSync(capturesFolder).sort(), [
    "captures.json",
    "day.PNG",
    "week.png",
  ])
  assert.equal(
    fs.readFileSync(path.join(capturesFolder, "week.png"), "utf8"),
    "week before",
  )
  const registered = readBeforeCaptures(leafFolder)
  assert.ok(registered)
  assert.match(registered.takenAt, ISO_TIME)
  assert.deepEqual(
    { ...registered, takenAt: "" },
    {
      takenAt: "",
      head: repo.git(worktree, "rev-parse", "HEAD"),
      captures: [
        {
          file: "day.PNG",
          sha256:
            "a0f67b20585abe5f281fb601c2646370a78671d15edfb96f347f2b1605a173f2",
        },
        {
          file: "week.png",
          sha256:
            "6c137fcf3a31066b974fb516ee3a67794226bd0189f90b0c959560c07a24a970",
        },
      ],
    },
  )
})

test("capture before is refused for paths that give no usable image, and once the leaf changed a file", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext)
  const captures = path.join(path.dirname(repo.root), "captures")
  repo.write(path.join(captures, "week.png"), "week before")
  repo.write(path.join(captures, "mobile/week.png"), "week before, mobile")
  repo.write(path.join(captures, "notes.txt"), "not an image")
  fs.mkdirSync(path.join(captures, "empty"))
  assert.deepEqual(repo.runPrTree(worktree, "capture", "before"), {
    exitCode: 2,
    output: "",
    errorOutput: "Usage: pr-tree capture before <folder or image>…\n",
  })
  assert.deepEqual(
    repo.runPrTree(worktree, "capture", "before", path.join(captures, "empty")),
    {
      exitCode: 2,
      output: "",
      errorOutput: '"Before" captures are refused:\n- no image was found\n',
    },
  )

  const file = path.join(worktree, "services/frontend/src/dayTimeline.tsx")
  repo.write(file, "export const hours = 12\n")
  assert.deepEqual(
    repo.runPrTree(
      worktree,
      "capture",
      "before",
      captures,
      path.join(captures, "notes.txt"),
      "missing.png",
    ),
    {
      exitCode: 2,
      output: "",
      errorOutput: `"Before" captures are refused:\n- a tracked file is already modified: "before" means before editing any file\n- ${captures}/notes.txt is not an image (.png, .jpg, .jpeg, .webp, .gif)\n- ${worktree}/missing.png does not exist\n- several images share a name, and captures are kept by name: week.png\n`,
    },
  )
  repo.commitAll(worktree, "feat(frontend): compact day timeline | NC-1520")
  assert.deepEqual(
    repo.runPrTree(
      worktree,
      "capture",
      "before",
      path.join(captures, "week.png"),
    ),
    {
      exitCode: 2,
      output: "",
      errorOutput:
        '"Before" captures are refused:\n- the leaf already has 1 commit(s): "before" means before editing any file\n',
    },
  )
})

test("capture before is refused for a leaf that has no such step", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext, {
    plan: buildPlan({ leaves: [buildLeaf({ kind: "logic" })] }),
  })
  repo.write(path.join(worktree, "week.png"), "week before")
  assert.deepEqual(repo.runPrTree(worktree, "capture", "before", "week.png"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'The leaf 4.2 has no "before" captures to take: it is a logic leaf, or the repo turned the step off.\n',
  })
})
