// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { createRepoWithLaunchedLeaf } from "./support/launchedLeaf.mjs"

test("decide records what the developer decided for a leaf without changing the plan: its brief carries it, or its follow-ups' briefs once it is launched", (testContext) => {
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

  // A launched leaf: the decision is kept for the agents that take the leaf up.
  assert.deepEqual(
    repo.runPrTree("", "decide", "NC-1499", "4.2", "No animation."),
    {
      exitCode: 0,
      output:
        "Recorded for the leaf 4.2, which is launched already: the brief of each follow-up launched from now on carries the decision, and the plan is unchanged. An agent at work on the leaf does not have it.\n",
      errorOutput: "",
    },
  )
  assert.deepEqual(repo.runPrTree("", "decide", "NC-1499", "9.9", " "), {
    exitCode: 2,
    output: "",
    errorOutput:
      "Nothing is recorded for the leaf 9.9 of NC-1499:\n- the plan has no such leaf\n- the decision is empty\n",
  })
})
