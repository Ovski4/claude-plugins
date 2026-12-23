// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildPlaceholderValues,
  fillPlaceholders,
  groupChangedFilesByPackage,
  listUnknownPlaceholders,
} from "../scripts/lib/commandPlaceholders.mjs"

/** @type {Parameters<typeof buildPlaceholderValues>[0]} */
const LEAF_FACTS = {
  mainCheckout: "/home/dev/my projects/navixis",
  packageName: "frontend",
  changedFiles: [
    { path: "src/day timeline.tsx", change: "modified", addedLines: 12 },
    { path: "src/it's.spec.ts", change: "added", addedLines: 30 },
    { path: "src/gone.ts", change: "deleted", addedLines: 0 },
    { path: "src/removed.test.ts", change: "deleted", addedLines: 0 },
    { path: "README.md", change: "modified", addedLines: 1 },
  ],
  trackedFiles: [
    "README.md",
    "src/day timeline.tsx",
    "src/day timeline.test.tsx",
    "src/day timeline.stories.tsx",
    "src/gone.test.ts",
    "src/it's.spec.ts",
    "src/month.test.ts",
    "other/day timeline.test.tsx",
  ],
  readTrackedFile: () => "",
  slot: 1,
  firstPorts: { storybook: 6008, vite: 5173 },
}

test("the files are those that still exist, the test files those changed or beside a changed file, each quoted for the shell", () => {
  assert.deepEqual(buildPlaceholderValues(LEAF_FACTS), {
    mainCheckout: "'/home/dev/my projects/navixis'",
    package: "'frontend'",
    files: "'src/day timeline.tsx' 'src/it'\\''s.spec.ts' 'README.md'",
    testFiles: "'src/day timeline.test.tsx' 'src/it'\\''s.spec.ts'",
    slot: "1",
    "port.storybook": "6009",
    "port.vite": "5174",
  })
  assert.deepEqual(
    buildPlaceholderValues({ ...LEAF_FACTS, changedFiles: [], slot: 0 }),
    {
      mainCheckout: "'/home/dev/my projects/navixis'",
      package: "'frontend'",
      files: "",
      testFiles: "",
      slot: "0",
      "port.storybook": "6008",
      "port.vite": "5173",
    },
  )
})

test("a test file of the changed file's folder or the folder above it that names it by a relative path is a test file of the area", () => {
  /** @type {Record<string, string>} */
  const textOfFile = {
    "auth/auth.test.ts": [
      'await import("./cases/login.js")',
      'import { other } from "./cases/logout.js"',
    ].join("\n"),
    "auth/session.test.ts": 'import { a } from "./cases/logout.js"',
    "billing/invoice.test.ts": 'import { a } from "../auth/cases/login.js"',
  }
  const readFiles = /** @type {string[]} */ ([])
  const values = buildPlaceholderValues({
    ...LEAF_FACTS,
    changedFiles: [
      {
        path: "auth/cases/login.ts",
        change: "modified",
        addedLines: 4,
      },
    ],
    trackedFiles: [
      "auth/cases/login.ts",
      "auth/auth.test.ts",
      "auth/session.test.ts",
      "billing/invoice.test.ts",
    ],
    readTrackedFile: (trackedFile) => {
      readFiles.push(trackedFile)
      return textOfFile[trackedFile] ?? ""
    },
  })
  assert.deepEqual(
    [values.testFiles, readFiles],
    ["'auth/auth.test.ts'", ["auth/auth.test.ts", "auth/session.test.ts"]],
  )
})

test("a changed file is checked by the deepest package that holds it, and by the leaf's package when none does", () => {
  const changedFile = (/** @type {string} */ filePath) => ({
    path: filePath,
    change: /** @type {const} */ ("modified"),
    addedLines: 1,
  })
  const packages = {
    services: { path: "services" },
    frontend: { path: "services/frontend" },
    pure: { path: "packages/pure" },
  }
  assert.deepEqual(
    groupChangedFilesByPackage(
      [
        changedFile("services/frontend/src/day.tsx"),
        changedFile("services/frontend-admin/src/day.tsx"),
        changedFile("docs/map.md"),
      ],
      packages,
      "pure",
    ),
    [
      { packageName: "pure", changedFiles: [changedFile("docs/map.md")] },
      {
        packageName: "services",
        changedFiles: [changedFile("services/frontend-admin/src/day.tsx")],
      },
      {
        packageName: "frontend",
        changedFiles: [changedFile("services/frontend/src/day.tsx")],
      },
    ],
  )
  assert.deepEqual(groupChangedFilesByPackage([], packages, "pure"), [
    { packageName: "pure", changedFiles: [] },
  ])
  // A package's folder is the same with or without "./" and a last "/"; a package that
  // is the whole repo holds what no deeper package does.
  assert.deepEqual(
    groupChangedFilesByPackage(
      [
        changedFile("services/frontend/src/day.tsx"),
        changedFile("docs/map.md"),
      ],
      { frontend: { path: "./services/frontend/" }, repo: { path: "." } },
      "frontend",
    ),
    [
      {
        packageName: "frontend",
        changedFiles: [changedFile("services/frontend/src/day.tsx")],
      },
      { packageName: "repo", changedFiles: [changedFile("docs/map.md")] },
    ],
  )
})

test("a command's placeholders are replaced, and those that resolve to nothing are named", () => {
  const placeholderValues = {
    mainCheckout: "/home/dev/navixis",
    package: "frontend",
    files: "'src/day.tsx'",
    testFiles: "",
    slot: "1",
    "port.storybook": "6009",
  }
  assert.deepEqual(
    fillPlaceholders(
      "cp {mainCheckout}/next-env.d.ts . && PORT={port.storybook} pnpm --filter {package} lint {files} # slot {slot}, ${HOME}, {a,b}",
      placeholderValues,
    ),
    {
      command:
        "cp /home/dev/navixis/next-env.d.ts . && PORT=6009 pnpm --filter frontend lint 'src/day.tsx' # slot 1, ${HOME}, {a,b}",
      emptyPlaceholders: [],
    },
  )
  assert.deepEqual(
    fillPlaceholders("pnpm vitest run {testFiles}", placeholderValues),
    { command: "pnpm vitest run ", emptyPlaceholders: ["testFiles"] },
  )
})

test("a placeholder nothing replaces is unknown: a misspelt name, a port the settings do not declare", () => {
  assert.deepEqual(
    listUnknownPlaceholders(
      "PORT={port.storybook} OTHER={port.vite} pnpm test {files} {testfiles} ${HOME}",
      ["storybook"],
    ),
    ["port.vite", "testfiles"],
  )
})
