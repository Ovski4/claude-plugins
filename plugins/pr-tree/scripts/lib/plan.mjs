// @ts-check
// The plan of a story: its breakdown into leaves, one small PR each. plan.json is written
// by the orchestrator and approved by the developer; nothing starts from a plan that is
// not approved. This module holds the plan's shape; what its fields say one against
// another is checked by planRules.mjs, and whether its approval stands by approval.mjs.
import fs from "node:fs"
import path from "node:path"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import { readCheckedJsonFile, writeJsonFile } from "./jsonFiles.mjs"
import { LOCAL_FOLDER } from "./settings.mjs"
import {
  checkJsonText,
  filledText,
  listOf,
  objectOf,
  oneOf,
  optional,
  textMatching,
  trueOrFalse,
  wholeNumber,
} from "./shape.mjs"
import { LEAF_KINDS } from "./stepCatalog.mjs"
import { TARGETS_CHOICES } from "./targetBranches.mjs"

/**
 * @typedef {object} Leaf the unit of work: one purpose, one agent, one branch, one draft PR
 * @property {string} id short and stable, used in folder names: "4.2"
 * @property {string} slug used in the branch and worktree names: "day-header"
 * @property {string} title "Day header"
 * @property {string} ticket the story's key or the key of one of its sub-tasks
 * @property {import("./stepCatalog.mjs").LeafKind} kind
 * @property {string} package a key of the settings' `packages`
 * @property {string} lane leaves of two lanes share no file and can be written at the
 *   same time: "Week view"
 * @property {string} purpose one sentence
 * @property {{ path: string, change: "create" | "modify" | "delete" }[]} owns the files
 *   it writes or deletes; a file it moves is deleted at its old path and created at its
 *   new one
 * @property {string[]} needs the ids of the leaves whose code it builds on
 * @property {string} [stackedOn] the id of the one leaf whose open PR it is stacked on
 * @property {number} estimateLines
 * @property {number} wave the wave the plan proposes it in, from 1
 * @property {string} doneWhen
 * @property {string[]} tests the tests expected
 * @property {string} context the domain in a few lines, and the traps
 * @property {{ ref: string, leaveOut: string[], knownDefects: { defect: string, fix: string }[] }} [sourceToCopy]
 *   an unmerged branch or an old draft to start from
 * @property {string[]} decided choices made on purpose, that no review finding reopens;
 *   none when plan.json leaves it out
 * @property {boolean} regressionProof true when it changes a shared component: its PR
 *   carries before / after captures with their pixel diff; false when plan.json leaves
 *   it out
 * @property {string[]} uses the exclusive resources of the settings it needs; none when
 *   plan.json leaves it out
 * @property {{ file: string, components: string[], designLinks: string[] }} [specs]
 *   `ui` leaves only: the approved specs file and the sections of it this leaf implements
 * @property {"agent" | "orchestrator"} [writtenBy] who writes the leaf's code; "agent"
 *   when absent. `orchestrator`: no agent is started, the orchestrator records the same
 *   steps from the leaf's worktree and passes the same gate.
 * @property {string} [smokeRun] the command that shows the leaf's code runs for real,
 *   run from the worktree's root by `pr-tree run smoke`; without it the leaf has no
 *   smoke step
 * @property {"developer"} [decidedBy] the entry is a correction the developer gave: no
 *   model changes it afterwards
 */

/**
 * @typedef {object} PlanSettings what describes this story, frozen at approval
 * @property {string} tool the one AI tool that runs this plan, a key of the settings' `tools`
 * @property {number} lineTarget the number of added or modified lines a leaf aims under
 * @property {number} lineLimit the number of lines a leaf may never pass
 * @property {number} [agentsPerWave] read by nothing: the plans written while the number
 *   of agents at a time was a setting of the plan have it, and stay approved. That
 *   number is the developer's preference `agentsAtATime`
 * @property {"draft-pr"} handover each leaf is committed, pushed and opened as a draft PR
 * @property {number} quickReviewUnder a PR to review is announced as quick when other
 *   leaves wait for its merge and its diff is under this number of lines
 * @property {number} orchestratorLeafUnder only a leaf estimated under this number of
 *   lines may be written by the orchestrator
 * @property {import("./targetBranches.mjs").TargetsChoice} [targets] where the leaves'
 *   PRs go; "story" when absent
 */

/**
 * @typedef {object} Approval written when the developer approves the plan
 * @property {string} at the day of the approval, "2026-11-26"
 * @property {string} hash of everything in plan.json except the approval
 * @property {"page" | "chat"} via
 * @property {string} authorization the developer's own words authorizing the agents to
 *   commit, push and open draft PRs for this plan
 * @property {{ gitCommit: string, jira: { key: string, updated: string }[], specs: { file: string, sha256: string }[] }} fingerprint
 *   what the plan was built on
 * @property {ApprovedChange[]} [changes] the changes of the plan the developer approved
 *   since, oldest first: each kept the authorization above
 */
/**
 * @typedef {object} ApprovedChange a change of an approved plan the developer approved
 * @property {string} at the day they approved it, "2026-11-28"
 * @property {"page" | "chat"} via
 * @property {string} [words] their own words approving it, when given in the chat
 * @property {string[]} leaves the leaves it added, changed or removed
 */

/**
 * @typedef {object} Plan
 * @property {{ key: string, title: string }} story
 * @property {PlanSettings} settings
 * @property {Leaf[]} leaves
 * @property {{ id: string, about: string[], text: string, options: string[], answer?: number }[]} questions
 *   what neither the sources nor the code decide; `answer` is the developer's pick
 * @property {string[]} developerDecisions one sentence each, in the developer's words
 * @property {Approval} [approval] absent while the plan is a draft
 */

/**
 * A leaf's id names its folder under the plan folder, so it holds numbers and dots only.
 */
export const LEAF_ID = textMatching(
  /^[0-9]+(\.[0-9]+)*$/,
  "a leaf id made of numbers and dots, such as 4.2",
)

const TEXTS = listOf(filledText)

const CHECK_OF_LEAF_FIELD = {
  id: LEAF_ID,
  slug: filledText,
  title: filledText,
  ticket: filledText,
  kind: oneOf(LEAF_KINDS),
  package: filledText,
  lane: filledText,
  purpose: filledText,
  owns: listOf(
    objectOf({
      path: filledText,
      change: oneOf(["create", "modify", "delete"]),
    }),
  ),
  needs: TEXTS,
  stackedOn: optional(filledText),
  estimateLines: wholeNumber,
  wave: wholeNumber,
  doneWhen: filledText,
  tests: TEXTS,
  context: filledText,
  sourceToCopy: optional(
    objectOf({
      ref: filledText,
      leaveOut: TEXTS,
      knownDefects: listOf(objectOf({ defect: filledText, fix: filledText })),
    }),
  ),
  decided: optional(TEXTS),
  regressionProof: optional(trueOrFalse),
  uses: optional(TEXTS),
  specs: optional(
    objectOf({ file: filledText, components: TEXTS, designLinks: TEXTS }),
  ),
  writtenBy: optional(oneOf(["agent", "orchestrator"])),
  smokeRun: optional(filledText),
  decidedBy: optional(oneOf(["developer"])),
}

/**
 * What a leaf holds for the fields plan.json may leave out and the code always reads: a
 * leaf decides nothing ahead, asks for no before / after captures and uses no exclusive
 * resource unless its plan says so.
 */
const VALUE_OF_FIELD_LEFT_OUT = {
  decided: [],
  regressionProof: false,
  uses: [],
}

/**
 * @param {Plan} planAsWritten of the right shape, as plan.json holds it
 * @returns {Plan} the same plan, each leaf with the fields it left out
 */
const fillFieldsLeftOut = (planAsWritten) => ({
  ...planAsWritten,
  leaves: planAsWritten.leaves.map((leaf) => ({
    ...VALUE_OF_FIELD_LEFT_OUT,
    ...leaf,
  })),
})

/** What one entry of `leaves` must be, as plan.json writes it. */
export const LEAF_SHAPE = objectOf(CHECK_OF_LEAF_FIELD)

/** The fields a leaf of plan.json may have, in the order the plan writes them. */
export const LEAF_FIELD_NAMES = Object.keys(CHECK_OF_LEAF_FIELD)

const PLAN_SHAPE = objectOf({
  story: objectOf({ key: filledText, title: filledText }),
  settings: objectOf({
    tool: filledText,
    lineTarget: wholeNumber,
    lineLimit: wholeNumber,
    agentsPerWave: optional(wholeNumber),
    handover: oneOf(["draft-pr"]),
    quickReviewUnder: wholeNumber,
    orchestratorLeafUnder: wholeNumber,
    targets: optional(oneOf(TARGETS_CHOICES)),
  }),
  leaves: listOf(LEAF_SHAPE),
  questions: listOf(
    objectOf({
      id: filledText,
      about: TEXTS,
      text: filledText,
      options: listOf(filledText, { atLeast: 2, atMost: 4 }),
      answer: optional(wholeNumber),
    }),
  ),
  developerDecisions: TEXTS,
  approval: optional(
    objectOf({
      at: filledText,
      hash: filledText,
      via: oneOf(["page", "chat"]),
      authorization: filledText,
      fingerprint: objectOf({
        gitCommit: filledText,
        jira: listOf(objectOf({ key: filledText, updated: filledText })),
        specs: listOf(objectOf({ file: filledText, sha256: filledText })),
      }),
      changes: optional(
        listOf(
          objectOf({
            at: filledText,
            via: oneOf(["page", "chat"]),
            words: optional(filledText),
            leaves: listOf(filledText),
          }),
        ),
      ),
    }),
  ),
})

/**
 * A story's key names its plan folder: a Jira key, or a slug when the plan has no Jira
 * story.
 */
export const STORY_KEY = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/

const PLANS_FOLDER = `${LOCAL_FOLDER}/plans`
const PLAN_FILE = "plan.json"
/**
 * The stories that have a plan folder in this clone.
 * @param {string} mainCheckout
 * @returns {string[]}
 */
export function listStoriesWithPlan(mainCheckout) {
  const plansFolder = path.join(mainCheckout, PLANS_FOLDER)
  return fs.existsSync(plansFolder)
    ? fs
        .readdirSync(plansFolder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : []
}

/**
 * @param {string} mainCheckout
 * @param {string} story one of listStoriesWithPlan
 * @returns {string} the folder that holds everything about the story's plan
 */
export const locatePlanFolder = (mainCheckout, story) =>
  path.join(mainCheckout, PLANS_FOLDER, story)

/**
 * @param {string} planFolder
 * @returns {string} the file the orchestrator writes the plan in
 */
export const locatePlanFile = (planFolder) => path.join(planFolder, PLAN_FILE)

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @returns {string} the folder that holds the proofs of one leaf
 */
export const locateLeafFolder = (planFolder, leafId) =>
  path.join(planFolder, "leaves", leafId)

/**
 * @param {string} planFolder
 * @returns {Plan} the plan as written, each leaf with the fields it left out, or the
 *   command stops with every problem of its shape
 */
export function readPlan(planFolder) {
  const planFile = locatePlanFile(planFolder)
  const plan = /** @type {Plan | null} */ (
    readCheckedJsonFile(planFile, PLAN_SHAPE)
  )
  if (!plan)
    throw new CommandFailure(
      `${planFile} is missing: the story has no plan yet.`,
      EXIT_CODE_NOT_USABLE,
    )
  return fillFieldsLeftOut(plan)
}

/**
 * @param {string} planFolder
 * @returns {Plan | null} the plan as written, each leaf with the fields it left out;
 *   null when plan.json is missing or of the
 *   wrong shape, for what lists several plans and must not stop on one of them
 */
export function readPlanIfUsable(planFolder) {
  const planFile = locatePlanFile(planFolder)
  if (!fs.existsSync(planFile)) return null
  const { problems, content } = checkJsonText(
    fs.readFileSync(planFile, "utf8"),
    PLAN_SHAPE,
  )
  return problems.length
    ? null
    : fillFieldsLeftOut(/** @type {Plan} */ (content))
}

/**
 * @param {string} planFolder
 * @param {Plan} plan
 */
export const writePlan = (planFolder, plan) =>
  writeJsonFile(locatePlanFile(planFolder), plan)

/**
 * @param {{ leaves: { wave: number }[] }} plan
 * @returns {number[]} the waves the plan proposes, in order
 */
export const listWaves = (plan) =>
  [...new Set(plan.leaves.map((leaf) => leaf.wave))].sort(
    (wave, otherWave) => wave - otherWave,
  )

/**
 * The plan of a story before the orchestrator fills it: no leaf yet, and the settings
 * the developer prefers.
 * @param {{ key: string, title: string }} story
 * @param {import("./settings.mjs").Preferences & { tool: string }} preferences
 * @returns {Plan}
 */
export const buildEmptyPlan = (story, preferences) => ({
  story,
  settings: {
    tool: preferences.tool,
    lineTarget: preferences.lineTarget,
    lineLimit: preferences.lineLimit,
    handover: "draft-pr",
    quickReviewUnder: preferences.quickReviewUnder,
    orchestratorLeafUnder: preferences.orchestratorLeafUnder,
    targets: preferences.targets,
  },
  leaves: [],
  questions: [],
  developerDecisions: [],
})
