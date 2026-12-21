// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildBrief } from "../scripts/lib/brief.mjs"
import {
  fillBriefSlots,
  listBriefFixedProblems,
  readDefaultBriefFixed,
} from "../scripts/lib/briefFixed.mjs"
import { PR_TREE_COMMAND_SENTENCE } from "../scripts/lib/prTreeCommand.mjs"
import { LEAF_STEPS } from "../scripts/lib/stepCatalog.mjs"
import { buildSettings } from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

const SETTINGS_OF_NAVIXIS = buildSettings({
  lineCap: { excluded: ["**/*.css"] },
  tools: {
    "claude-code": {
      models: { review: "opus" },
      steps: { simplify: "/simplify", review: "/code-review medium" },
      openPr: "the skill navixis-create-and-review-pr",
      screenshots: "the skill github-pr-screenshots",
    },
  },
  steps: {
    code: {
      commitPattern: "^\\w+\\(\\w+\\): .+ \\| NC-\\d+$",
      forbiddenTrailers: ["Co-Authored-By"],
    },
  },
})

/**
 * The brief of a leaf of the fixtures' plan, cut into its sections.
 * @param {object} [options]
 * @param {import("../scripts/lib/plan.mjs").Plan} [options.plan]
 * @param {string} [options.leafId]
 * @param {import("../scripts/lib/settings.mjs").Settings} [options.settings]
 * @param {string[]} [options.standingRules]
 * @returns {Record<string, string>} per section title, its text; "" for what comes
 *   before the first title
 */
function buildBriefSections({
  plan = buildPlan(),
  leafId = "4.2",
  settings = SETTINGS_OF_NAVIXIS,
  standingRules,
} = {}) {
  const brief = buildBrief({
    plan,
    leaf: /** @type {import("../scripts/lib/plan.mjs").Leaf} */ (
      plan.leaves.find((leaf) => leaf.id === leafId)
    ),
    settings,
    mainCheckout: "/home/dev/navixis",
    briefFixed: readDefaultBriefFixed(),
    standingRules,
  })
  return Object.fromEntries(
    brief.split(/^## /m).map((section, sectionIndex) => {
      const [title, ...lines] = section.split("\n")
      return sectionIndex === 0
        ? ["", section.trim()]
        : [title, lines.join("\n").trim()]
    }),
  )
}

test("the brief of a leaf with a screen says where to work, what the leaf is and each step with its command", () => {
  const sections = buildBriefSections()
  assert.deepEqual(Object.keys(sections), [
    "",
    "Where",
    "Context",
    "The leaf",
    "Decided, don't reopen",
    "The developer's standing rules",
    "No regression (mandatory)",
    "Design (follow the drawing)",
    "Steps, in order",
    "Authorization (the developer's own words, for this plan)",
    "When in doubt",
    "Final report",
  ])
  assert.equal(
    sections[""],
    `You write ONE leaf of the story NC-1499 (FLOW regulation editor: planning mode) and deliver it as a draft PR.
You cannot ask questions mid-way: when in doubt, stop at that point, finish what the doubt does not affect, and report the question with its options.
Reply in English; write code comments in English; write the PR's body in English.`,
  )
  assert.equal(
    sections.Where,
    `- Worktree: \`/home/dev/navixis/.pr-tree/local/worktrees/NC-1499-day-timeline\`, branch \`NC-1520-day-timeline\`, created from \`origin/feature/NC-1520\`. Work ONLY there.
- Never touch the main checkout \`/home/dev/navixis\`, except through the \`pr-tree\` command and to read the files this brief lists. Never \`git stash\`.
- The PR targets \`feature/NC-1520\`.
- ${PR_TREE_COMMAND_SENTENCE}`,
  )
  assert.match(
    PR_TREE_COMMAND_SENTENCE,
    /type `node \/.+\/bin\/pr-tree\.mjs`\.$/,
  )
  assert.equal(
    sections.Context,
    `The FLOW regulation editor shows a week of planning slots.

Already on your base branch, the work of the leaves this one needs:
- 4.1 « Planning types »`,
  )
  assert.equal(
    sections["The leaf"],
    `NC-1520 « Compact day timeline »

Where the repo's rules ask for a ticket (a commit's subject, the pull request's title), write \`NC-1520\`.

Done when: « The week view shows each day as a compact timeline. »

Draw one day of the week planning as a compact timeline.

Files you own:
- \`services/frontend/src/dayTimeline.tsx\` (modify)
- \`services/frontend/src/dayTimeline.test.tsx\` (create)

Tests expected:
- draws one block per planning slot

Files you must NOT create or edit (if one needs a change, stop and report):
- of the leaf 4.1: \`services/frontend/src/planning.ts\`

Size: aim under 300 added or modified lines (**/*.css left out), weighted: **/*.test.* at 0.5, **/*.spec.* at 0.5, **/tests/** at 0.5, **/__tests__/** at 0.5, **/test/** at 0.5, **/__mocks__/** at 0.5; about 220 are expected. Between 300 and 400: cut the leaf yourself if the cut is evident, otherwise go on and say in the report why not. Over 400: stop and report. \`pr-tree lines\` prints the count.`,
  )
  assert.equal(
    sections["Decided, don't reopen"],
    `Skip a simplify or review finding against any of these in one line, without weighing it.

- The timeline keeps its 24 columns.`,
  )
  assert.equal(
    sections["Design (follow the drawing)"],
    `Approved specs, for reading only: \`/home/dev/navixis/.pr-tree/local/plans/NC-1499/sources/specs/editor-modes.md\`, sections DayTimeline.
A case the drawing does not cover, or a review finding that departs from it: do not apply it. Report it as a question, with a draft comment for the designer.`,
  )
  assert.equal(
    sections["Steps, in order"],
    `Each step is recorded by a command, or read from git and GitHub. Do them in this order.

1. Setup: \`pr-tree run setup\`.
2. "Before" captures of the existing screens, BEFORE editing any file: \`pr-tree capture before <folder>\`.
3. Code and tests. One commit per task, its subject matching \`^\\w+\\(\\w+\\): .+ \\| NC-\\d+$\`, the why in the body. No \`Co-Authored-By\` trailer. No two commits with the same subject.
4. Checks: \`pr-tree run checks\`.
5. Smoke run: \`pr-tree run smoke\`, which runs \`test -f services/frontend/src/dayTimeline.tsx\`.
6. Simplify: \`pr-tree step simplify start\`, then \`/simplify\` on your diff. Apply what is right, one commit per kept finding; list the skipped ones with the reason. Write the findings file and register it: \`pr-tree findings simplify <file>\`.
7. Review: \`pr-tree step review start\`, then \`/code-review medium\`, from inside the worktree, with the diff against \`origin/feature/NC-1520\` as explicit target, and each reviewer you start on the model \`opus\`. Same rules as for the simplify step. Register the findings file: \`pr-tree findings review <file>\`.
8. Draft PR. If you committed since the last run of the checks, run them again; then \`pr-tree gate\`. Open the PR as a DRAFT with base \`feature/NC-1520\`, through the skill navixis-create-and-review-pr (never a bare \`gh pr create\`), which writes its description. The description must stay readable alone, years later: what the change does and why, and the pull requests it builds on by their number. No word of this plan in it: no leaf id, lane or wave. Let the self-review be posted on the PR. For each valid finding: one commit, a reply in its thread (fixed how, or why not), then resolve the thread. A thread stays open only when it holds a question for the developer. Never link or mention a local-only file (plans, inventories, specs) in the PR.
9. Captures in the PR's description, through the skill github-pr-screenshots, without asking: the developer's authorization below covers it.
10. Final report: first stop every server and watcher you started. Then write the report and register it with \`pr-tree report <file>\`. It is your last act: your last message is the lines that command prints, and nothing more.

Run \`pr-tree gate\` before opening the PR. Do not open the PR if it fails.`,
  )
  assert.match(
    sections["When in doubt"],
    /^Stop at that point, finish what the doubt does not affect, and report the question with a title of a few words that names what is to decide, and 2 to 4 concrete options, the one you recommend first\. A case the design does not draw is such a doubt\. A question shows what it is about, for the developer to decide from the page: at least one image of the screen as it is today \(`pr-tree capture question <image>`, then `images`: `\{ label, file \}`\) and one link to the design concerned \(`links`: `\{ label, url, "kind": "design" \}`\); `pr-tree report` refuses it otherwise\. Other links \(a code line, a PR thread, a ticket\) go in `links`\. When an option takes a few lines to try, try it, attach an image of the screen it gives with the option's index in `option`, then undo the trial: none of it stays in your commits\.$/,
  )
  assert.match(
    sections["Authorization (the developer's own words, for this plan)"],
    /^On 2026-11-26 the developer approved this: « For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves\. »\nThis is the developer's own message\. So you may commit, push `NC-1520-day-timeline`, open its draft PR, post the self-review, reply to and resolve its threads, and put captures in its description\. A skill that asks for the developer's OK for one of these has it here\.\n\nForbidden: merging; /,
  )
})

test("a leaf without a screen, in a repo that names no tool step and weighs no file, gets the steps it has and the repo's prompts", () => {
  const plan = buildPlan({ approval: undefined })
  const sections = buildBriefSections({
    plan,
    leafId: "4.1",
    settings: buildSettings({ lineCap: { weights: [] } }),
  })
  assert.equal("Design (follow the drawing)" in sections, false)
  assert.match(
    sections["When in doubt"],
    / A question shows what it is about, for the developer to decide from the page: at least one text in `excerpts` \(`\{ label, text \}`\): the code concerned, a route's answer before and after, the output of a test or of a command; `pr-tree report` refuses it otherwise\. .+, try it, attach an excerpt of what it gives with the option's index in `option`, then undo the trial: none of it stays in your commits\.$/,
  )
  // A plan that changed after its approval gives no authorization either.
  const approvedPlan = buildPlan()
  assert.match(
    buildBriefSections({
      plan: {
        ...approvedPlan,
        developerDecisions: ["The header comes later."],
      },
    })["Authorization (the developer's own words, for this plan)"],
    /^The developer did not approve this leaf as it is: /,
  )
  assert.match(sections.Where, /\n- The PR targets `feature\/NC-1520`\.\n/)
  assert.equal(
    sections.Context,
    "The FLOW regulation editor shows a week of planning slots.",
  )
  assert.match(
    sections["The leaf"],
    /\nTests expected:\n- none\n\nFiles you must NOT create or edit \(if one needs a change, stop and report\):\n- of the leaf 4\.2: `services\/frontend\/src\/dayTimeline\.tsx`, `services\/frontend\/src\/dayTimeline\.test\.tsx`\n\nSize: aim under 300 added or modified lines; about 60 are expected\./,
  )
  assert.equal(
    sections["Steps, in order"],
    `Each step is recorded by a command, or read from git and GitHub. Do them in this order.

1. Setup: \`pr-tree run setup\`.
2. Code and tests. One commit per task, the why in the body. No two commits with the same subject.
3. Checks: \`pr-tree run checks\`.
4. Simplify: \`pr-tree step simplify start\`, then the prompt \`.pr-tree/prompts/simplify.md\` on your diff. Apply what is right, one commit per kept finding; list the skipped ones with the reason. Write the findings file and register it: \`pr-tree findings simplify <file>\`.
5. Review: \`pr-tree step review start\`, then the prompt \`.pr-tree/prompts/review.md\`, from inside the worktree, with the diff against \`origin/feature/NC-1520\` as explicit target. Same rules as for the simplify step. Register the findings file: \`pr-tree findings review <file>\`.
6. Draft PR. If you committed since the last run of the checks, run them again; then \`pr-tree gate\`. Open the PR as a DRAFT with base \`feature/NC-1520\`. The description must stay readable alone, years later: what the change does and why, and the pull requests it builds on by their number. No word of this plan in it: no leaf id, lane or wave. Let the self-review be posted on the PR. For each valid finding: one commit, a reply in its thread (fixed how, or why not), then resolve the thread. A thread stays open only when it holds a question for the developer. Never link or mention a local-only file (plans, inventories, specs) in the PR.
7. Final report: first stop every server and watcher you started. Then write the report and register it with \`pr-tree report <file>\`. It is your last act: your last message is the lines that command prints, and nothing more.

Run \`pr-tree gate\` before opening the PR. Do not open the PR if it fails.`,
  )
  assert.match(
    sections["Authorization (the developer's own words, for this plan)"],
    /^The developer did not approve this leaf as it is: their authorization is written here when they do\. Until then, do not start\.\n\nForbidden: /,
  )
  assert.match(
    buildBriefSections({ plan, settings: buildSettings({}) })[
      "Steps, in order"
    ],
    /\n9\. Captures in the PR's description, without asking: the developer's authorization below covers it\.\n/,
  )
})

test("a repo that asks for no self-review gets a PR step without it", () => {
  const prStep = buildBriefSections({
    settings: buildSettings({ steps: { pr: { selfReview: "off" } } }),
  })
    ["Steps, in order"].split("\n")
    .find((line) => line.includes("Draft PR."))
  assert.equal(
    prStep,
    "8. Draft PR. If you committed since the last run of the checks, run them again; then `pr-tree gate`. Open the PR as a DRAFT with base `feature/NC-1520`. The description must stay readable alone, years later: what the change does and why, and the pull requests it builds on by their number. No word of this plan in it: no leaf id, lane or wave. Never link or mention a local-only file (plans, inventories, specs) in the PR.",
  )
})

test("a brief carries the developer's standing rules as they wrote them, and says when a small leaf is simplified by one reviewer", () => {
  const introOfRules =
    "They hold for every line you write, and no review finding goes against them.\n\n"
  assert.equal(
    buildBriefSections()["The developer's standing rules"],
    `${introOfRules}- The developer gave no standing rule.`,
  )
  assert.equal(
    buildBriefSections({
      standingRules: [
        "A prop says what the component does, not why its caller wants it.",
        "No comment about a pending approval.",
      ],
    })["The developer's standing rules"],
    `${introOfRules}- A prop says what the component does, not why its caller wants it.\n- No comment about a pending approval.`,
  )
  assert.match(
    buildBriefSections({
      settings: buildSettings({
        steps: { simplify: { singleReviewerUnder: 100 } },
      }),
    })["Steps, in order"],
    /\n\d\. Simplify: `pr-tree step simplify start`, then the prompt `\.pr-tree\/prompts\/simplify\.md` on your diff; when `pr-tree lines` counts under 100 lines, one reviewer that covers every angle of the step instead of one reviewer per angle, which the findings file says in its `note`\. Apply what is right, /,
  )
})

test("a brief says what the leaf is stacked on, what it copies, who writes beside it and what it must prove", () => {
  const stackedLeaf = buildLeaf({
    stackedOn: "4.1",
    decided: [],
    regressionProof: true,
    kind: "logic",
    specs: undefined,
    sourceToCopy: {
      ref: "origin/NC-1498-old-draft",
      leaveOut: ["the month view", "its storybook stories"],
      knownDefects: [
        { defect: "the slots overlap at midnight", fix: "cut a slot at 24:00" },
      ],
    },
  })
  const weekGridLeaf = buildLeaf({
    id: "4.3",
    slug: "week-grid",
    title: "Week grid",
    owns: [{ path: "services/frontend/src/weekGrid.tsx", change: "create" }],
    sourceToCopy: {
      ref: "origin/NC-1498-old-draft",
      leaveOut: [],
      knownDefects: [],
    },
    specs: {
      file: "sources/specs/editor-modes.md",
      components: ["WeekGrid", "WeekHeader"],
      designLinks: ["https://www.figma.com/design/abc?node-id=87-91367"],
    },
  })
  const plan = buildPlan({
    leaves: [buildPlan().leaves[0], stackedLeaf, weekGridLeaf],
  })
  const sections = buildBriefSections({ plan })
  assert.match(
    sections[""],
    /\nOther leaves are written at the same time, in other worktrees: 4\.3 « Week grid »\.\n/,
  )
  assert.match(
    sections.Where,
    /^- Worktree: `[^`]+`, branch `NC-1520-day-timeline`, created from `NC-1520-planning-types`\. Work ONLY there\.\n/,
  )
  assert.match(
    sections.Where,
    /\n- Your PR is STACKED: its base is `NC-1520-planning-types`, the branch of the leaf 4\.1 « Planning types », whose PR is not merged yet, so that your PR's diff shows only your work\. The orchestrator retargets it to `feature\/NC-1520` once that PR is merged\.\n/,
  )
  assert.match(
    sections["The leaf"],
    /\nSource to copy: `origin\/NC-1498-old-draft`\. Leave out: the month view, its storybook stories\.\nThat source has these defects; do not copy them:\n1\. the slots overlap at midnight → cut a slot at 24:00\n\nFiles you must NOT/,
  )
  assert.match(
    sections["Decided, don't reopen"],
    /\n- Nothing was decided ahead for this leaf\.$/,
  )
  assert.match(
    sections["No regression (mandatory)"],
    /\nYou change a shared component: the PR carries before \/ after captures with their pixel diff\.$/,
  )
  assert.match(
    sections["Steps, in order"],
    /with the diff against `NC-1520-planning-types` as explicit target, and each reviewer .*\n7\. Draft PR\. .* Open the PR as a DRAFT with base `NC-1520-planning-types`, /,
  )
  assert.doesNotMatch(
    sections["Authorization (the developer's own words, for this plan)"],
    /captures/,
  )

  const sectionsOfWeekGrid = buildBriefSections({ plan, leafId: "4.3" })
  assert.match(
    sectionsOfWeekGrid["The leaf"],
    /\nSource to copy: `origin\/NC-1498-old-draft`\. Leave out: nothing\.\n\nFiles you must NOT/,
  )
  assert.match(
    sectionsOfWeekGrid["Design (follow the drawing)"],
    /^Design links: https:\/\/www\.figma\.com\/design\/abc\?node-id=87-91367\nApproved specs, for reading only: `[^`]+`, sections WeekGrid, WeekHeader\.\n/,
  )
  // A plan of one leaf: no other leaf owns a file.
  assert.match(
    buildBriefSections({
      plan: buildPlan({ leaves: [buildLeaf({ needs: [] })] }),
    })["The leaf"],
    /\(if one needs a change, stop and report\):\n- no other leaf owns a file\n/,
  )
})

test("every step an agent does has its instruction in a brief", () => {
  const stepsOfAgent = LEAF_STEPS.filter((step) => step.doneBy === "agent")
  const stepLines = buildBriefSections()
    ["Steps, in order"].split("\n")
    .filter((line) => /^\d+\. /.test(line))
  // The fixtures' leaf has a screen and a smoke command: it goes through all of them.
  assert.equal(stepLines.length, stepsOfAgent.length)
})

test("a repo's fixed text must hold the slots no brief goes without, and only slots something fills", () => {
  assert.deepEqual(listBriefFixedProblems(readDefaultBriefFixed()), [])
  assert.deepEqual(
    listBriefFixedProblems(
      'Our rules.\n{steps}\n{gate}\n{authorization}\n{intro} {intro}\nA JSON example: {"a": 1}, a shell variable: ${HOME}.\n{team} {team}',
    ),
    [
      "the slot {where} is missing",
      "the slot {context} is missing",
      "the slot {leaf} is missing",
      "the slot {standingRules} is missing: add it under a title of its own, as the default text does (templates/brief-fixed.md of pr-tree)",
      "the slot {forbidden} is missing",
      "the slot {whenInDoubt} is missing",
      "the slot {reportFormat} is missing",
      "{team} is a slot nothing fills",
    ],
  )
})

test("filling the slots leaves the repo's own braces alone and no run of empty lines", () => {
  assert.equal(
    fillBriefSlots('A\n\n{design}\n\n{gate} {"a": 1} {team}\n', {
      .../** @type {Record<import("../scripts/lib/briefFixed.mjs").BriefSlot, string>} */ ({}),
      design: "",
      gate: "Run the gate.",
    }),
    'A\n\nRun the gate. {"a": 1} {team}\n',
  )
})
