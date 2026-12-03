// @ts-check
// The rules of a plan, declared once: the id each problem carries, the group it is
// counted in, and the rule in one sentence, as the orchestrator reads it before writing
// the plan.

/**
 * @typedef {"leaves" | "files" | "order" | "settings" | "locks"} RuleGroup
 * `leaves`: what a leaf says by itself. `files`: the files the leaves own. `order`: the
 * needs, the waves and stacking. `settings`: the plan's settings, its tool and its
 * questions. `locks`: what a model may not change.
 */

/**
 * @typedef {object} PlanRule
 * @property {string} id
 * @property {RuleGroup} group
 * @property {string} sentence
 */

/** @type {readonly PlanRule[]} */
export const PLAN_RULES = [
  {
    id: "L1",
    group: "leaves",
    sentence:
      "Leaf ids are unique, made of numbers and dots (4.2). Slugs are unique, made of lowercase words joined by hyphens.",
  },
  {
    id: "L2",
    group: "leaves",
    sentence:
      "Each leaf has a purpose of one sentence, a package of the settings and a ticket of the story.",
  },
  {
    id: "L3",
    group: "leaves",
    sentence:
      "A leaf's estimate is not over the plan's line target: over it, the leaf is split.",
  },
  {
    id: "L4",
    group: "leaves",
    sentence:
      "A ui leaf names an approved specs file of the plan's sources, and the sections of it that it implements.",
  },
  {
    id: "L5",
    group: "leaves",
    sentence: "A leaf expects at least one test, except a contract leaf.",
  },
  {
    id: "L6",
    group: "leaves",
    sentence:
      "A smoke command uses only the placeholders the settings' commands may use.",
  },
  {
    id: "O1",
    group: "leaves",
    sentence:
      "Only a leaf estimated under the plan's orchestratorLeafUnder is written by the orchestrator.",
  },
  {
    id: "F1",
    group: "files",
    sentence: "No path is created by two leaves, nor listed twice by one leaf.",
  },
  {
    id: "F2",
    group: "files",
    sentence:
      "No path is owned by two leaves of the same wave, nor by two leaves that do not need one another.",
  },
  {
    id: "F3",
    group: "files",
    sentence:
      "A modified path exists, or is created by a leaf the leaf needs. A created path does not exist.",
  },
  {
    id: "N1",
    group: "order",
    sentence: "Needs name leaves of the plan and form no cycle.",
  },
  {
    id: "N2",
    group: "order",
    sentence:
      "When the plan has contract leaves, every other leaf needs one of them, directly or not, and a contract leaf is alone in its wave.",
  },
  {
    id: "N3",
    group: "order",
    sentence:
      "A leaf's wave is after the wave of each leaf it needs; when the needed leaf is on another feature branch, one more wave after the last leaf of that branch.",
  },
  {
    id: "S1",
    group: "order",
    sentence:
      "A leaf may be stacked on one leaf it needs, of the same target branch, which is not stacked itself.",
  },
  {
    id: "W1",
    group: "order",
    sentence: "A wave has at most agentsPerWave leaves written by an agent.",
  },
  {
    id: "X1",
    group: "order",
    sentence:
      "A leaf uses only exclusive resources of the settings, and no two leaves of a wave use the same one.",
  },
  {
    id: "P1",
    group: "settings",
    sentence:
      "The plan's line target is not over its line limit, and it allows at least one agent at a time.",
  },
  {
    id: "T1",
    group: "settings",
    sentence:
      "The plan's tool is one of the settings, and names each step a tool names its own way, unless the repo gives a prompt for the step.",
  },
  {
    id: "Q1",
    group: "settings",
    sentence: "No question of the plan waits for the developer's answer.",
  },
  {
    id: "K1",
    group: "locks",
    sentence:
      "A leaf the developer decided stays as they decided it, until a new correction of theirs.",
  },
  {
    id: "K2",
    group: "locks",
    sentence:
      "A launched leaf keeps its id, slug, ticket, files, needs, kind and package: what is left to do goes to a new leaf.",
  },
]
