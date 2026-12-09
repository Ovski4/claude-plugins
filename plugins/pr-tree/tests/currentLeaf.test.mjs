// @ts-check
// How an agent command finds its leaf from the branch it is run on, and `pr-tree lines`.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { createRepoWithLaunchedLeaf } from "./support/launchedLeaf.mjs"
import { buildPlan } from "./support/planFixtures.mjs"

test("lines counts what the leaf's commits add since its base, renames and excluded files aside, test files at their weight", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext)
  assert.deepEqual(repo.runPrTree(worktree, "lines"), {
    exitCode: 0,
    output:
      "Leaf 4.2 (NC-1520-day-timeline): 0 added or modified lines since feature/NC-1520, in 0 commit(s).\nTarget 300, limit 400: within the target.\nLeft out of the count: **/*.css (no changed file matches). Lines weighed: **/*.test.* at 0.5, **/*.spec.* at 0.5, **/tests/** at 0.5, **/__tests__/** at 0.5, **/test/** at 0.5, **/__mocks__/** at 0.5; every other file counts 1. Deleted lines and binary files do not count; uncommitted changes are not counted yet. Lines you only moved count as added: declare them with pr-tree lines --moved <n>, each weighed like its file.\n",
    errorOutput: "",
  })

  const source = path.join(worktree, "services/frontend/src")
  repo.write(
    path.join(source, "dayTimeline.tsx"),
    "export const hours = 24\nexport const days = 7\n",
  )
  repo.write(path.join(source, "day header.test.tsx"), "one\ntwo\nthree\n")
  fs.renameSync(
    path.join(source, "week.css"),
    path.join(source, "weekView.css"),
  )
  repo.write(path.join(source, "day.png"), "\0\x01\x02binary\0")
  repo.commitAll(worktree, "feat(frontend): compact day timeline | NC-1520")
  fs.renameSync(
    path.join(source, "day header.test.tsx"),
    path.join(source, "dayHeader.test.tsx"),
  )
  repo.commitAll(worktree, "refactor(frontend): rename\tthe test | NC-1520")
  // A commit on the base after the launch is not the leaf's work.
  repo.git("", "switch", "--quiet", "feature/NC-1520")
  repo.write("services/frontend/src/other.ts", "1\n2\n3\n4\n")
  repo.commitAll("", "feat(frontend): another leaf merged | NC-1520")
  repo.git("", "switch", "--quiet", "main")

  assert.equal(
    repo.runPrTree(path.join(worktree, "services"), "lines").output,
    "Leaf 4.2 (NC-1520-day-timeline): 3 weighted added or modified lines (4 raw, of which 3 at weight 0.5) since feature/NC-1520, in 2 commit(s).\nTarget 300, limit 400: within the target.\nLeft out of the count: **/*.css (services/frontend/src/weekView.css). Lines weighed: **/*.test.* at 0.5, **/*.spec.* at 0.5, **/tests/** at 0.5, **/__tests__/** at 0.5, **/test/** at 0.5, **/__mocks__/** at 0.5; every other file counts 1. Deleted lines and binary files do not count; uncommitted changes are not counted yet. Lines you only moved count as added: declare them with pr-tree lines --moved <n>, each weighed like its file.\n",
  )
})

test("lines says what to do over the target and over the limit, takes off the lines the agent declares as only moved, and records the developer's acceptance of a size over the limit", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(
    testContext,
    {
      settings: { lineCap: { weights: [] } },
      plan: buildPlan({
        settings: { ...buildPlan().settings, lineTarget: 2, lineLimit: 3 },
      }),
    },
  )
  const file = path.join(worktree, "services/frontend/src/planning.ts")
  repo.write(file, "1\n2\n3\n")
  repo.commitAll(worktree, "feat(frontend): planning | NC-1520")
  assert.equal(
    repo.runPrTree(worktree, "lines").output,
    "Leaf 4.2 (NC-1520-day-timeline): 3 added or modified lines since feature/NC-1520, in 1 commit(s).\nTarget 2, limit 3: over the target, under the limit. Cut the leaf yourself if the cut is evident; otherwise go on and say why in the report (overTarget).\nNo file is left out of the count. Every line counts 1. Deleted lines and binary files do not count; uncommitted changes are not counted yet. Lines you only moved count as added: declare them with pr-tree lines --moved <n>, each weighed like its file.\n",
  )
  repo.write(file, "1\n2\n3\n4\n")
  repo.commitAll(worktree, "feat(frontend): more planning | NC-1520")
  assert.match(
    repo.runPrTree(worktree, "lines").output,
    /^Leaf 4\.2 .*: 4 added or modified lines .*\nTarget 2, limit 3: over the limit\. Stop and report, unless lines were only moved: declare them with pr-tree lines --moved <n>\.\n/,
  )

  // Two of the four lines were only moved: the agent says so, and two are left to compare.
  assert.equal(
    repo.runPrTree(worktree, "lines", "--moved", "2").output,
    'Leaf 4.2 (NC-1520-day-timeline): 4 added or modified lines since feature/NC-1520, in 2 commit(s).\nYou declared 2 of them as only moved: 2 are compared with the target and the limit. Give the same number as "movedLines" in your report.\nTarget 2, limit 3: within the target.\nNo file is left out of the count. Every line counts 1. Deleted lines and binary files do not count; uncommitted changes are not counted yet. Lines you only moved count as added: declare them with pr-tree lines --moved <n>, each weighed like its file.\n',
  )
  assert.match(
    repo.runPrTree(worktree, "lines").output,
    /\nYou declared 2 of them as only moved: 2 are compared/,
  )
  for (const refusedCount of ["5", "many", "-1"])
    assert.deepEqual(
      repo.runPrTree(worktree, "lines", "--moved", refusedCount),
      {
        exitCode: 2,
        output: "",
        errorOutput: `"${refusedCount}" cannot be the leaf's moved lines: give a whole number, at most the 4 weighted lines the leaf adds or modifies.\n`,
      },
    )
  assert.deepEqual(repo.runPrTree(worktree, "lines", "--moved"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'Usage: pr-tree lines [--moved <lines only moved>] [--accepted "<the developer\'s own words>"]\n',
  })
  // Declaring none takes an earlier declaration back.
  assert.match(
    repo.runPrTree(worktree, "lines", "--moved", "0").output,
    /\nTarget 2, limit 3: over the limit\./,
  )

  // The developer accepts the 4 lines: their words are kept as they are.
  const words = "  OK, 4 lignes : le correctif va dans cette PR "
  assert.match(
    repo.runPrTree(worktree, "lines", "--accepted", words).output,
    /\nTarget 2, limit 3: over the limit, accepted by the developer up to 4 lines on \d{4}-\d\d-\d\dT[\d:.]+Z: "  OK, 4 lignes : le correctif va dans cette PR "\. The gate passes on size while the leaf stays at 4 lines or fewer\. Give the same words as "overLimitAcceptance" in your report\.\n/,
  )
  // The leaf grows past what was accepted.
  repo.write(file, "1\n2\n3\n4\n5\n")
  repo.commitAll(worktree, "feat(frontend): even more planning | NC-1520")
  assert.match(
    repo.runPrTree(worktree, "lines").output,
    /\nTarget 2, limit 3: over the limit, and over the 4 lines the developer accepted\. Stop and report, or ask the developer again and record their words with pr-tree lines --accepted "<their words>"\.\n/,
  )
  assert.deepEqual(repo.runPrTree(worktree, "lines", "--accepted", " "), {
    exitCode: 2,
    output: "",
    errorOutput:
      "Give the developer's own words accepting the leaf's size: --accepted \"<their words>\".\n",
  })
  // Within the limit once the moved lines are taken off: there is nothing to accept.
  assert.deepEqual(
    repo.runPrTree(worktree, "lines", "--moved", "3", "--accepted", "ok"),
    {
      exitCode: 2,
      output: "",
      errorOutput:
        "The leaf's 2 lines are not over the limit of 3: there is no size to accept.\n",
    },
  )
  // The refused command declared no moved lines.
  assert.doesNotMatch(repo.runPrTree(worktree, "lines").output, /You declared/)

  // An acceptance recorded before the count had weights says no kind: it counted raw lines.
  repo.write(path.join(leafFolder, "size-acceptance.json"), {
    acceptedLines: 5,
    words: "ok for 5",
    acceptedAt: "2026-12-01T09:00:00.000Z",
    head: "0000000",
  })
  assert.match(
    repo.runPrTree(worktree, "lines").output,
    /\nTarget 2, limit 3: over the limit, accepted by the developer up to 5 raw lines on 2026-12-01T09:00:00\.000Z: "ok for 5"\. The gate passes on size while the leaf stays at 5 raw lines or fewer\./,
  )
})

test("an agent command is refused, with code 2, on a branch no launch recorded", (testContext) => {
  const { repo, worktree, planFolder } = createRepoWithLaunchedLeaf(testContext)
  assert.deepEqual(repo.runPrTree("", "lines"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'The branch "main" is no leaf\'s: no launch of a plan recorded it. This command runs from the worktree of a launched leaf.\n',
  })
  fs.rmSync(path.join(planFolder, "launches.jsonl"))
  assert.match(
    repo.runPrTree(worktree, "lines").errorOutput,
    /^The branch "NC-1520-day-timeline" is no leaf's/,
  )
  fs.rmSync(path.join(repo.root, ".pr-tree/local"), { recursive: true })
  assert.match(
    repo.runPrTree(worktree, "lines").errorOutput,
    /^The branch "NC-1520-day-timeline" is no leaf's/,
  )
  repo.git(worktree, "switch", "--quiet", "--detach")
  assert.match(
    repo.runPrTree(worktree, "lines").errorOutput,
    /^The branch "" is no leaf's/,
  )
})

test("an agent command is refused when the plan is not approved, lost the leaf, or the base is gone", (testContext) => {
  const { repo, worktree, planFolder } = createRepoWithLaunchedLeaf(
    testContext,
    {
      plan: buildPlan({ approval: undefined, leaves: [] }),
    },
  )
  repo.git("", "branch", "--quiet", "-D", "feature/NC-1520")
  assert.deepEqual(repo.runPrTree(worktree, "lines"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'The branch NC-1520-day-timeline cannot be worked on:\n- the plan of NC-1499 is not approved\n- the plan of NC-1499 has no leaf "4.2"\n- the base the branch was launched from is gone: feature/NC-1520\n',
  })

  repo.write(
    path.join(planFolder, "launches.jsonl"),
    '{"leaf": "../4.2"}\n\nnot json\n',
  )
  const refusedRegister = repo.runPrTree(worktree, "lines")
  assert.equal(refusedRegister.exitCode, 2)
  assert.match(
    refusedRegister.errorOutput,
    /launches\.jsonl is refused:\n- line 1: "leaf" must be a leaf id made of numbers and dots, such as 4\.2\n- line 1: "at" is missing\n(- line 1: .*\n)+- line 2: the file is not JSON: /,
  )
})

test("a plan that is missing or of the wrong shape stops the command with code 2", (testContext) => {
  const { repo, worktree, planFolder } = createRepoWithLaunchedLeaf(testContext)
  repo.write(path.join(planFolder, "plan.json"), { story: { key: "NC-1499" } })
  const refusedPlan = repo.runPrTree(worktree, "lines")
  assert.equal(refusedPlan.exitCode, 2)
  assert.match(
    refusedPlan.errorOutput,
    /plan\.json is refused:\n- "story\.title" is missing\n- "settings" is missing\n/,
  )
  fs.rmSync(path.join(planFolder, "plan.json"))
  assert.deepEqual(repo.runPrTree(worktree, "lines"), {
    exitCode: 2,
    output: "",
    errorOutput: `${planFolder}/plan.json is missing: the story has no plan yet.\n`,
  })
})
