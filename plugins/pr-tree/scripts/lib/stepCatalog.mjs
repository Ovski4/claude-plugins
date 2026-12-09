// @ts-check
// The steps of a leaf's checklist, declared once: who does each, which kinds of leaf it
// applies to, and how it is proven. Everything that shows or decides a step reads it here.
// A repo may turn a step off or rename it in the "steps" field of its settings.
import {
  filledText,
  listOf,
  objectOf,
  oneOf,
  optional,
  regularExpressionSource,
  trueOrFalse,
  wholeNumber,
} from "./shape.mjs"

/**
 * @typedef {"contract" | "logic" | "ui"} LeafKind
 * `contract`: types, props, signatures, written first and alone. `logic`: code without a
 * screen. `ui`: code with a screen, which needs captures.
 */
/** @type {readonly LeafKind[]} */
export const LEAF_KINDS = ["contract", "logic", "ui"]

/**
 * @typedef {"git" | "github" | "command" | "file"} ProofKind
 * What a script reads to decide a step. `git`: the leaf's branch. `github`: the leaf's PR.
 * `command`: a command the CLI ran itself. `file`: a file in the leaf's folder.
 */
/**
 * @typedef {"observed" | "attested"} ProofLevel
 * `observed`: a script saw it. `attested`: a model wrote a file whose form a script
 * checked. The two are never shown alike.
 */

/**
 * @typedef {object} StepDefinition
 * @property {string} id the same for every tool and every plan: "simplify"
 * @property {{ en: string, fr: string }} label
 * @property {"agent" | "ci" | "orchestrator" | "developer"} doneBy
 * @property {readonly LeafKind[]} kinds the kinds of leaf that have this step
 * @property {"smokeRun"} [onlyWithLeafField] the field of a leaf that the plan must fill
 *   for the leaf to have this step
 * @property {ProofKind} proof
 * @property {ProofLevel} level
 * @property {boolean} [isNamedByTool] true when what the agent types to do the step
 *   differs per AI tool ("/simplify"): the plan's tool must name it, or the repo must
 *   give a prompt for it
 * @property {boolean} isRequired true when the tree's logic relies on the step: a repo
 *   cannot turn it off
 * @property {Record<string, import("./shape.mjs").ShapeCheck>} [options] the fields a
 *   repo may set for this step beside "enabled" and "label"
 */

const UI_ONLY = /** @type {const} */ (["ui"])

/**
 * In checklist order: what an agent does, then what happens after it.
 * @type {readonly StepDefinition[]}
 */
export const LEAF_STEPS = [
  {
    id: "setup",
    label: { en: "Worktree setup", fr: "Préparation du worktree" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "command",
    level: "observed",
    isRequired: false,
  },
  {
    id: "captures-before",
    label: { en: '"Before" captures', fr: "Captures « avant »" },
    doneBy: "agent",
    kinds: UI_ONLY,
    proof: "file",
    level: "observed",
    isRequired: false,
  },
  {
    id: "code",
    label: { en: "Code and tests", fr: "Code et tests" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "git",
    level: "observed",
    isRequired: true,
    options: {
      commitPattern: optional(regularExpressionSource),
      forbiddenTrailers: optional(listOf(filledText)),
    },
  },
  {
    id: "checks",
    label: { en: "Checks", fr: "Vérifications" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "command",
    level: "observed",
    isRequired: false,
  },
  {
    id: "smoke",
    label: { en: "Smoke run", fr: "Essai réel" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    onlyWithLeafField: "smokeRun",
    proof: "command",
    level: "observed",
    isRequired: false,
  },
  {
    id: "simplify",
    isNamedByTool: true,
    label: { en: "Simplification", fr: "Simplification" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "file",
    level: "attested",
    isRequired: false,
    // `singleReviewerUnder`: a leaf whose size is under this number of lines is
    // simplified by one reviewer that covers every angle of the step, instead of one
    // reviewer per angle. Without it the step always runs whole.
    options: { singleReviewerUnder: optional(wholeNumber) },
  },
  {
    id: "review",
    isNamedByTool: true,
    label: { en: "Code review", fr: "Revue de code" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "file",
    level: "attested",
    isRequired: false,
    // TODO: `byOrchestrator` is accepted and changes nothing yet: the review run by the
    // orchestrator on each PR, after the report, comes with the orchestrator's check.
    options: { byOrchestrator: optional(trueOrFalse) },
  },
  {
    id: "pr",
    label: {
      en: "Draft PR and self-review",
      fr: "PR brouillon et auto-relecture",
    },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "github",
    level: "observed",
    isRequired: true,
    options: { selfReview: optional(oneOf(["required", "off"])) },
  },
  {
    id: "captures-pr",
    label: { en: "Captures in the PR", fr: "Captures dans la PR" },
    doneBy: "agent",
    kinds: UI_ONLY,
    proof: "github",
    level: "observed",
    isRequired: false,
  },
  {
    id: "report",
    label: { en: "Final report", fr: "Rapport final" },
    doneBy: "agent",
    kinds: LEAF_KINDS,
    proof: "file",
    level: "attested",
    isRequired: false,
  },
  {
    id: "ci",
    label: { en: "PR checks", fr: "CI de la PR" },
    doneBy: "ci",
    kinds: LEAF_KINDS,
    proof: "github",
    level: "observed",
    isRequired: false,
  },
  {
    id: "orchestrator-check",
    label: {
      en: "Checked by the orchestrator",
      fr: "Vérifiée par l'orchestrateur",
    },
    doneBy: "orchestrator",
    kinds: LEAF_KINDS,
    proof: "file",
    level: "attested",
    isRequired: false,
  },
  {
    id: "developer-review",
    label: { en: "Reviewed by you", fr: "Relue par toi" },
    doneBy: "developer",
    kinds: LEAF_KINDS,
    proof: "github",
    level: "observed",
    isRequired: true,
  },
  {
    id: "merged",
    label: { en: "Merged", fr: "Mergée" },
    doneBy: "developer",
    kinds: LEAF_KINDS,
    proof: "github",
    level: "observed",
    isRequired: true,
  },
]

/** @type {import("./shape.mjs").ShapeCheck} */
const enabledOfRequiredStep = (value, where) =>
  value === true
    ? []
    : [`"${where}" cannot be turned off: the tree relies on this step`]

/**
 * The "steps" field of the settings: per step id, what the repo changes.
 * - `enabled`: false removes the step from every leaf's checklist. Default true.
 * - `label`: the step's name in the pages, per language.
 * - the step's own options, as StepDefinition.options names them.
 */
export const STEP_OVERRIDES_SHAPE = objectOf(
  Object.fromEntries(
    LEAF_STEPS.map((step) => [
      step.id,
      optional(
        objectOf({
          enabled: optional(
            step.isRequired ? enabledOfRequiredStep : trueOrFalse,
          ),
          label: optional(
            objectOf({ en: optional(filledText), fr: optional(filledText) }),
          ),
          ...step.options,
        }),
      ),
    ]),
  ),
)

/**
 * @typedef {Record<string, { enabled?: boolean, label?: { en?: string, fr?: string } }>} StepOverrides
 */

/**
 * @typedef {{ kind: LeafKind, smokeRun?: string }} LeafWithSteps what of a leaf decides
 *   which steps it has
 */

/**
 * The steps a leaf goes through in this repo, in order.
 * @param {LeafWithSteps} leaf
 * @param {StepOverrides} stepOverrides the "steps" field of the settings
 * @returns {StepDefinition[]}
 */
export function listStepsOfLeaf(leaf, stepOverrides) {
  return LEAF_STEPS.filter(
    (step) =>
      step.kinds.includes(leaf.kind) &&
      (!step.onlyWithLeafField || Boolean(leaf[step.onlyWithLeafField])) &&
      stepOverrides[step.id]?.enabled !== false,
  ).map((step) => ({
    ...step,
    label: { ...step.label, ...stepOverrides[step.id]?.label },
  }))
}

/**
 * @param {StepOverrides} stepOverrides the "steps" field of the settings
 * @returns {boolean} whether the author of a pull request must review it for the step
 *   "pr" to be done: the repo's `pr.selfReview`, "required" unless it says "off"
 */
export const isSelfReviewRequired = (stepOverrides) =>
  /** @type {{ selfReview?: string } | undefined} */ (stepOverrides.pr)
    ?.selfReview !== "off"

/**
 * The ids of the steps a leaf goes through in this repo, in order.
 * @param {LeafWithSteps} leaf
 * @param {{ steps: StepOverrides }} settings
 */
export const listStepIdsOfLeaf = (leaf, settings) =>
  listStepsOfLeaf(leaf, settings.steps).map((step) => step.id)

/**
 * The name of every step in this repo, for a text written in English.
 * @param {StepOverrides} stepOverrides the "steps" field of the settings
 * @returns {Record<string, string>} per step id
 */
export const listEnglishStepLabels = (stepOverrides) =>
  Object.fromEntries(
    LEAF_STEPS.map((step) => [
      step.id,
      stepOverrides[step.id]?.label?.en ?? step.label.en,
    ]),
  )

/**
 * @template {{ id: string }} Step
 * @param {readonly Step[]} steps a whole checklist, which holds every step of its catalog
 * @param {string} stepId
 * @returns {Step}
 */
export const findStepOfChecklist = (steps, stepId) =>
  /** @type {Step} */ (steps.find((step) => step.id === stepId))

/**
 * @typedef {object} PageStep what a page needs of a step to name it and say who did it
 * @property {string} id
 * @property {{ en: string, fr: string }} label as the repo names it
 * @property {StepDefinition["doneBy"]} doneBy
 */

/**
 * The steps of a leaf as a page shows them, in checklist order.
 * @param {StepOverrides} stepOverrides the "steps" field of the settings
 * @returns {PageStep[]}
 */
export const listStepsForPage = (stepOverrides) =>
  LEAF_STEPS.map(({ id, label, doneBy }) => ({
    id,
    label: { ...label, ...stepOverrides[id]?.label },
    doneBy,
  }))
