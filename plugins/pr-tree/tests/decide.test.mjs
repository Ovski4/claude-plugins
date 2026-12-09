// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { createRepoWithLaunchedLeaf } from "./support/launchedLeaf.mjs"

test("decide records what the developer decided for a leaf not launched yet: its brief carries it and the plan is unchanged", (testContext) => {
  const { repo, planFolder } = createRepoWithLaunchedLeaf(testContext)
  repo.write(path.join(repo.homeFolder, ".config/pr-tree/preferences.json"), {
    standingRules: ["A name makes its line understandable on its own."],
  })
  const planFile = path.join(planFolder, "plan.json")
  const planBefore = fs.readFileSync(planFile, "utf8")

  assert.deepEqual(
    repo.runPrTree("", "decide", "NC-1499", "4.1", " Read in chunks of 10. "),
    {
      exitCode: 0,
      output:
        "Recorded for the leaf 4.1: its brief carries the decision, and the plan is unchanged.\n",
      errorOutput: "",
    },
  )
  repo.runPrTree("", "decide", "NC-1499", "4.1", "No filter on the model.")
  assert.match(
    fs.readFileSync(path.join(planFolder, "briefs/4.1.md"), "utf8"),
    /\n- Read in chunks of 10\. \(decided by the developer on \d{4}-\d\d-\d\d\)\n- No filter on the model\. \(decided by the developer on \d{4}-\d\d-\d\d\)\n/,
  )
  assert.equal(fs.readFileSync(planFile, "utf8"), planBefore)
  // Every brief written holds the developer's standing rules, read from their own file.
  assert.match(
    fs.readFileSync(path.join(planFolder, "briefs/4.1.md"), "utf8"),
    /\n## The developer's standing rules\n\n[^\n]+\n\n- A name makes its line understandable on its own\.\n/,
  )

  assert.deepEqual(
    repo.runPrTree("", "decide", "NC-1499", "4.2", "Too late."),
    {
      exitCode: 2,
      output: "",
      errorOutput:
        'Nothing is recorded for the leaf 4.2 of NC-1499:\n- the leaf is launched already, and its agent has its brief: give the decision to a follow-up (pr-tree launch <leaf> --story <story> --follow-up "<what to do>")\n',
    },
  )
  assert.deepEqual(repo.runPrTree("", "decide", "NC-1499", "9.9", " "), {
    exitCode: 2,
    output: "",
    errorOutput:
      "Nothing is recorded for the leaf 9.9 of NC-1499:\n- the plan has no such leaf\n- the decision is empty\n",
  })
})
