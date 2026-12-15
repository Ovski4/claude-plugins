// @ts-check
// What the Follow view says of a drift, of a leaf's status, of a feature branch's
// status and of an empty queue, in the reader's language; and how it finds a node of
// the tree in the state.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  describeDrift,
  describeEmptyQueue,
  describeLeafStatus,
  findIntegrationStatus,
  findNodeInState,
} from "../scripts/page/scripts/followCompose.mjs"
import { buildFollowedState } from "./support/followPageFixtures.mjs"
import { ENGLISH, FRENCH } from "./support/readerLanguages.mjs"

const LABEL_OF_STEP = {
  code: "Code et tests",
  review: "Revue de code",
  pr: "PR",
}

test("each kind of drift is said in one line", () => {
  /**
   * @param {import("../scripts/lib/drift.mjs").DriftKind} kind
   * @param {object} facts
   */
  const describe = (kind, facts) =>
    describeDrift(
      { leaf: "4.2", kind, facts: /** @type {any} */ (facts) },
      LABEL_OF_STEP,
      FRENCH,
    )
  const size = { lines: 320, target: 300, limit: 400 }
  assert.deepEqual(
    [
      describe("file-outside-plan", { paths: ["a.ts", "b.ts"] }),
      describe("file-of-another-leaf", {
        paths: ["a.ts"],
        ownerLeafIds: ["4.1"],
      }),
      describe("over-estimate", { lines: 176, estimate: 100 }),
      describe("over-target", size),
      describe("over-target", { ...size, reason: "one table" }),
      describe("over-limit", { lines: 420, limit: 400 }),
      describe("over-limit", {
        lines: 420,
        limit: 400,
        acceptedLines: 420,
        acceptedLineKind: "weighted",
        acceptedWords: "ok pour 420",
      }),
      describe("over-limit", {
        lines: 420,
        limit: 400,
        acceptedLines: 480,
        acceptedLineKind: "raw",
        acceptedWords: "ok pour 480",
      }),
      describe("wrong-base", {
        base: "main",
        expectedBases: ["feature/NC-1520", "NC-1520-types"],
      }),
      describe("not-a-draft", {}),
      describe("step-out-of-order", {
        laterDoneStep: "pr",
        skippedSteps: ["code", "review"],
      }),
      describe("commit-format", {
        commitPattern: "^feat",
        subjectsOffPattern: ["wip"],
        forbiddenTrailers: [],
        subjectsWithForbiddenTrailer: [],
      }),
      describe("commit-format", {
        subjectsOffPattern: [],
        forbiddenTrailers: ["Co-Authored-By"],
        subjectsWithForbiddenTrailer: ["feat: a", "feat: b"],
      }),
      describe("changed-after-ready", {}),
      describe("plan-changed", {
        changedFields: ["owns", "needs"],
        isNewLeaf: false,
      }),
      describe("plan-changed", { changedFields: [], isNewLeaf: true }),
      describe("stack-too-deep", { base: "NC-1520-day", stackedLeafId: "4.3" }),
    ],
    [
      "fichiers que le plan ne donne à aucune feuille : a.ts, b.ts",
      "fichiers d'une autre feuille : a.ts (feuille 4.1)",
      "176 lignes, plus de 1,5 fois les 100 estimées par le plan",
      "320 lignes, au-dessus de la cible de 300 et sous la limite de 400 · l'agent n'a pas donné de raison",
      "320 lignes, au-dessus de la cible de 300 et sous la limite de 400 · raison de l'agent : one table",
      "420 lignes, au-dessus de la limite de 400",
      "420 lignes, au-dessus de la limite de 400 · accepté par toi jusqu'à 420 lignes : « ok pour 420 »",
      "420 lignes, au-dessus de la limite de 400 · accepté par toi jusqu'à 480 lignes brutes : « ok pour 480 »",
      "sa PR vise main ; elle doit viser feature/NC-1520 ou NC-1520-types",
      "sa PR a été ouverte prête, pas en brouillon",
      "« PR » est faite alors qu'une étape précédente ne l'est pas : Code et tests, Revue de code",
      'sujets de commit qui ne suivent pas ^feat : "wip"',
      'commits avec une mention interdite (Co-Authored-By) : "feat: a", "feat: b"',
      "un push est arrivé sur sa PR après ta relecture",
      "sa fiche dans le plan a changé depuis l'approbation : owns, needs",
      "le plan n'avait pas cette feuille quand il a été approuvé",
      "sa PR vise NC-1520-day, la branche de la feuille 4.3, elle-même empilée",
    ],
  )
})

test("a leaf's status is said in words, with the step that fails or runs and the leaves it needs", () => {
  /**
   * @param {string} status
   * @param {object} [leaf]
   */
  const describe = (status, leaf = {}) =>
    describeLeafStatus(
      /** @type {any} */ ({ status, steps: [], needs: [], ...leaf }),
      LABEL_OF_STEP,
      ENGLISH,
    )
  assert.deepEqual(
    [
      ...[
        "merged",
        "mergeable",
        "to-review",
        "ready",
        "reported",
        "launchable",
        "planned",
      ].map((status) => describe(status)),
      describe("failed", { steps: [{ id: "code", state: "failed" }] }),
      describe("running", {
        steps: [
          { id: "code", state: "done" },
          { id: "review", state: "running" },
        ],
      }),
      describe("running", { steps: [{ id: "code", state: "waiting" }] }),
      describe("blocked", {
        needs: [
          { leaf: "4.1", met: false },
          { leaf: "4.2", met: true },
          { leaf: "4.3", met: false },
        ],
      }),
    ],
    [
      "Merged",
      "Ready to merge",
      "To review",
      "Reviewed",
      "Report received",
      "Ready to launch",
      "Planned",
      "Failed: Code et tests",
      "Running: Revue de code",
      "Agent at work",
      "Needs 4.1, 4.3",
    ],
  )
})

test("a feature branch is merged, to merge, failed or waiting; an empty queue says why; a node is found in the state", () => {
  /** @param {string[]} states of the five steps */
  const findStatus = (...states) =>
    findIntegrationStatus(
      /** @type {any} */ (states.map((state) => ({ state }))),
    )
  assert.deepEqual(
    [
      findStatus("done", "done", "done", "done", "done"),
      findStatus("done", "done", "done", "done", "yours"),
      findStatus("done", "done", "failed", "done", "waiting"),
      findStatus("done", "waiting", "waiting", "waiting", "waiting"),
    ],
    ["merged", "mergeable", "failed", "waiting"],
  )
  /** @param {object} counts */
  const describeQueue = (counts) =>
    describeEmptyQueue(
      /** @type {any} */ ({ counts, pullRequestsWaitingOnOthers: [] }),
      FRENCH,
    )
  assert.deepEqual(
    [
      // A leaf the developer gave up is not waited for.
      describeQueue({ leaves: 3, merged: 2, cancelled: 1, running: 0 }),
      describeQueue({ leaves: 3, merged: 1, cancelled: 0, running: 1 }),
      describeQueue({ leaves: 3, merged: 1, cancelled: 0, running: 2 }),
      describeQueue({ leaves: 3, merged: 1, cancelled: 0, running: 0 }),
      describeQueue({ leaves: 0, merged: 0, cancelled: 0, running: 0 }),
    ],
    [
      "Tout est mergé.",
      "Rien ne t'attend. 1 agent travaille.",
      "Rien ne t'attend. 2 agents travaillent.",
      "Rien ne t'attend.",
      "Rien ne t'attend.",
    ],
  )

  const state = buildFollowedState()
  const [group] = state.groups
  assert.deepEqual(
    [
      findNodeInState(state, { kind: "leaf", id: "3" }),
      findNodeInState(state, { kind: "integration", branch: group.branch }),
      findNodeInState(state, { kind: "leaf", id: "9" }),
      findNodeInState(state, { kind: "integration", branch: "feature/gone" }),
      findNodeInState(state, null),
      findNodeInState(
        { ...state, groups: [{ ...group, kind: "main", integration: null }] },
        { kind: "integration", branch: group.branch },
      ),
    ],
    [{ leaf: group.leaves[1], group }, { group }, null, null, null, null],
  )
})
