// @ts-check
// The panel of the Follow view: what is known of the picked leaf, or of the picked
// feature branch's pull request: its facts, the developer's move when there is one,
// each step with its proof line, and the drift from the plan.
import { DEVELOPER_MOVE_OF_LEAF_STATUS } from "../../lib/developerMoveOfLeafStatus.mjs"
import {
  describeDrift,
  describeLeafStatus,
  findIntegrationStatus,
  findNodeInState,
} from "./followCompose.mjs"
import { drawPullRequestLink, drawStepMark } from "./followMarks.mjs"
import { drawChangesRequest, drawQuestionsOfLeaf } from "./followMoves.mjs"
import { describeProofLine, findPullRequestStateName } from "./followProof.mjs"
import { createElement, getElement, replaceContent } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("../../lib/computeState.mjs").StepState} StepState */
/** @typedef {import("../../lib/githubFacts.mjs").PrFacts} PrFacts */

/**
 * @param {FollowView} view
 * @param {string} headingKey the name of the list's heading in the dictionary
 * @param {StepState[]} steps
 * @param {"leaf" | "integration"} checklist which checklist the steps belong to
 * @returns {(HTMLElement | null)[]} the heading, then one line per step: its mark, its
 *   name, its state in words and its proof
 */
function drawStepList(view, headingKey, steps, checklist) {
  const { translate, words } = view
  const labelOfStep =
    checklist === "leaf" ? view.labelOfStep : view.labelOfIntegrationStep
  return [
    createElement("h3", {
      className: "section-heading",
      text: translate(headingKey),
    }),
    createElement(
      "ol",
      { className: "step-list" },
      steps.map((step) =>
        createElement("li", { "data-step": step.id }, [
          drawStepMark(step, null),
          createElement("strong", { text: labelOfStep[step.id] }),
          createElement("span", {
            className: `step-state ${step.state}`,
            text: translate(`stepState.${step.state}`),
          }),
          step.state === "not-applicable"
            ? null
            : createElement("p", {
                className: "proof-line",
                text: describeProofLine(step, {
                  checklist,
                  doneBy: view.doerOfStep[step.id],
                  words,
                }),
              }),
        ]),
      ),
    ),
  ]
}

/**
 * @param {FollowView} view
 * @param {PrFacts | null} pullRequest
 * @returns {HTMLElement} the pull request's number and where it stands, as a link; or
 *   that there is none yet
 */
const drawPullRequestFact = ({ translate }, pullRequest) =>
  pullRequest
    ? drawPullRequestLink(
        pullRequest,
        translate("node.prWithState", {
          number: pullRequest.number,
          state: translate(
            `node.prState.${findPullRequestStateName({ prState: pullRequest.state, isDraft: pullRequest.isDraft })}`,
          ),
        }),
      )
    : createElement("span", { text: translate("node.noPr") })

/**
 * The developer's move on a pull request: the link that opens it where they act, and,
 * but for a merge, what they do there.
 * @param {FollowView} view
 * @param {"review" | "merge" | "ci-failed" | null} move
 * @param {PrFacts | null} pullRequest
 * @returns {(HTMLElement | null)[]}
 */
function drawDevelopersMove({ translate }, move, pullRequest) {
  if (!move || !pullRequest) return []
  return [
    drawPullRequestLink(
      pullRequest,
      translate(`node.move.${move}`, { number: pullRequest.number }),
      "developers-move",
    ),
    move === "merge"
      ? null
      : createElement("p", {
          className: "page-hint",
          text: translate(`node.move.${move}.hint`),
        }),
  ]
}

/**
 * @param {[string, (Node | null)[]][]} facts each fact's name and what it holds; a fact
 *   that holds nothing is not drawn
 */
const drawFacts = (facts) =>
  createElement(
    "dl",
    { className: "leaf-fields" },
    facts.flatMap(([name, content]) =>
      content.some(Boolean)
        ? [
            createElement("dt", { text: name }),
            createElement("dd", {}, content),
          ]
        : [],
    ),
  )

/**
 * @param {FollowView} view
 * @param {import("../../lib/computeState.mjs").LeafState} leaf
 * @returns {(HTMLElement | null)[]}
 */
function drawLeafNode(view, leaf) {
  const { translate, words, labelOfStep, agentStepIds } = view
  const { launch } = leaf
  const driftOfLeaf =
    /** @type {import("../../lib/computeState.mjs").State} */ (
      view.state
    ).drift.filter((driftItem) => driftItem.leaf === leaf.id)
  const move = DEVELOPER_MOVE_OF_LEAF_STATUS[leaf.status] ?? null
  /** @param {string} content */
  const text = (content) => document.createTextNode(content)
  const showInPlan = createElement("button", {
    type: "button",
    className: "show-in-plan",
    text: translate("node.showInPlan"),
  })
  showInPlan.addEventListener("click", () => view.showLeafInPlan(leaf.id))
  return [
    createElement("h2", {
      className: "section-heading panel-leaf",
      text: `${leaf.id} · ${leaf.title}`,
    }),
    view.leafIdsOfPagePlan.includes(leaf.id) ? showInPlan : null,
    createElement("p", {
      className: `node-status ${leaf.status}`,
      text: describeLeafStatus(leaf, labelOfStep, translate),
    }),
    // A leaf the developer gave up asks them nothing more: only why they did is shown.
    ...(leaf.cancellation
      ? [
          createElement("p", {
            text: translate("node.cancellationReason", {
              reason: leaf.cancellation.reason,
            }),
          }),
        ]
      : [
          ...drawQuestionsOfLeaf(view, leaf),
          ...drawDevelopersMove(view, move, leaf.pr),
          ...drawChangesRequest(view, leaf),
        ]),
    drawFacts([
      [translate("node.ticket"), [text(leaf.ticket)]],
      [translate("node.pr"), [drawPullRequestFact(view, leaf.pr)]],
      [
        translate("node.branch"),
        launch.branch === null
          ? []
          : [
              createElement("code", {
                text: translate("node.branchOnBase", {
                  branch: launch.branch,
                  base: /** @type {string} */ (launch.base),
                }),
              }),
            ],
      ],
      [
        translate("node.worktree"),
        launch.worktree === null
          ? []
          : [createElement("code", { text: launch.worktree })],
      ],
      [
        translate("node.needs"),
        leaf.needs.length
          ? [
              text(
                leaf.needs
                  .map((need) =>
                    translate(need.met ? "node.need.met" : "node.need.notMet", {
                      leaf: need.leaf,
                    }),
                  )
                  .join(", "),
              ),
            ]
          : [],
      ],
      [
        translate("node.launch"),
        [
          text(
            launch.since === null
              ? translate("node.launch.never")
              : translate(
                  launch.live ? "node.launch.live" : "node.launch.reported",
                  {
                    time: words.formatTime(launch.since),
                    slot: /** @type {number} */ (launch.slot),
                  },
                ),
          ),
        ],
      ],
    ]),
    ...drawStepList(
      view,
      "node.steps.agent",
      leaf.steps.filter((step) => agentStepIds.includes(step.id)),
      "leaf",
    ),
    ...drawStepList(
      view,
      "node.steps.after",
      leaf.steps.filter((step) => !agentStepIds.includes(step.id)),
      "leaf",
    ),
    ...(driftOfLeaf.length
      ? [
          createElement("h3", {
            className: "section-heading",
            text: translate("node.drift"),
          }),
          createElement(
            "ul",
            { className: "problems drift-list" },
            driftOfLeaf.map((driftItem) =>
              createElement("li", {
                "data-drift": driftItem.kind,
                text: describeDrift(driftItem, labelOfStep, translate),
              }),
            ),
          ),
        ]
      : []),
  ]
}

/**
 * @param {FollowView} view
 * @param {import("../../lib/computeState.mjs").Group} group a feature branch
 * @returns {(HTMLElement | null)[]}
 */
function drawIntegrationNode(view, group) {
  const { translate } = view
  const integration = /** @type {NonNullable<typeof group.integration>} */ (
    group.integration
  )
  const status = findIntegrationStatus(integration.steps)
  const leavesNotMerged = group.leaves
    .filter((leaf) => leaf.status !== "merged" && leaf.status !== "cancelled")
    .map((leaf) => leaf.id)
  return [
    createElement("h2", {
      className: "section-heading panel-leaf",
      text: translate("tree.integration", {
        branch: group.branch,
        mainBranch: view.mainBranch,
      }),
    }),
    createElement("p", {
      className: `node-status ${status}`,
      text: translate(`integrationStatus.${status}`),
    }),
    ...drawDevelopersMove(
      view,
      status === "mergeable" ? "merge" : null,
      integration.pr,
    ),
    drawFacts([
      [translate("node.pr"), [drawPullRequestFact(view, integration.pr)]],
    ]),
    leavesNotMerged.length
      ? createElement("p", {
          text: translate("node.waitsForLeaves", {
            leaves: leavesNotMerged.join(", "),
          }),
        })
      : null,
    ...drawStepList(
      view,
      "node.steps.integration",
      integration.steps,
      "integration",
    ),
  ]
}

/**
 * Draws the panel of the picked node; how to pick one when none is.
 * @param {FollowView} view
 */
export function drawNodePanel(view) {
  const node = view.state && findNodeInState(view.state, view.pickedNode)
  replaceContent(
    getElement("follow-panel"),
    !node
      ? [
          createElement("p", {
            className: "page-hint",
            text: view.translate("node.empty"),
          }),
        ]
      : "leaf" in node
        ? drawLeafNode(view, node.leaf)
        : drawIntegrationNode(view, node.group),
  )
}
