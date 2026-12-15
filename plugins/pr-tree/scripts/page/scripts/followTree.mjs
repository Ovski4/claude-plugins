// @ts-check
// The tree of the Follow view: the leaves under the branch their pull requests target,
// each with its pull request, its size, the marks of its steps and its status; a
// feature branch ends with the row of the pull request that takes it to the main branch.
import {
  describeLeafStatus,
  findIntegrationStatus,
  isSameNode,
} from "./followCompose.mjs"
import { drawPullRequestLink, drawStepMark } from "./followMarks.mjs"
import { describeWeightedShares } from "./followProof.mjs"
import { createElement, getElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("./followCompose.mjs").FollowNode} FollowNode */
/** @typedef {import("../../lib/computeState.mjs").StepState} StepState */

const TREE_COLUMNS = ["leaf", "pr", "lines", "steps", "state"]

/**
 * @param {FollowView} view
 * @param {FollowNode} node
 * @param {string} name what the row is called
 * @returns {HTMLButtonElement} the button that picks the node, pressed when it is picked
 */
function drawNodePick(view, node, name) {
  const pickButton = createElement("button", {
    type: "button",
    className: "leaf-pick node-pick",
    text: name,
    "aria-pressed": String(isSameNode(view.pickedNode, node)),
  })
  pickButton.addEventListener("click", () => view.pickNode(node))
  return pickButton
}

/**
 * @typedef {"waiting" | "unmerged" | "drift"} TreeFilter
 * A display choice of the tree; it changes what is shown, never a fact.
 * `waiting`: fades every row that has nothing for the developer to do.
 * `unmerged`: removes the merged leaves.
 * `drift`: fades every row without a drift from the plan.
 */
/** @type {TreeFilter[]} */
export const TREE_FILTERS = ["waiting", "unmerged", "drift"]

/**
 * Draws one box per display choice of the tree, above it.
 * @param {FollowView} view
 */
export function drawTreeFilters(view) {
  getElement("follow-filters").replaceChildren(
    createElement("legend", {
      className: "visually-hidden",
      text: view.translate("filters.title"),
    }),
    ...TREE_FILTERS.map((filter) => {
      const box = createElement("input", { type: "checkbox" })
      box.checked = view.filters.includes(filter)
      box.addEventListener("change", () => view.setFilter(filter, box.checked))
      return createElement("label", { "data-filter": filter }, [
        box,
        document.createTextNode(view.translate(`filters.${filter}`)),
      ])
    }),
  )
}

/**
 * Finishes a row of the tree: faded when a display choice says so, and picked by a click
 * anywhere on it, as by its name's button; a link or a button of the row keeps its own
 * click.
 * @param {FollowView} view
 * @param {FollowNode} node what the row shows
 * @param {number} driftCount how many drifts from the plan the node has
 * @param {HTMLTableRowElement} row
 * @returns {HTMLTableRowElement} the same row
 */
function makeRowOfTree(view, node, driftCount, row) {
  const waitsForDeveloper =
    /** @type {import("../../lib/computeState.mjs").State} */ (
      view.state
    ).developerQueue.some((item) => isSameNode(item.node, node))
  row.classList.toggle(
    "faded",
    (view.filters.includes("waiting") && !waitsForDeveloper) ||
      (view.filters.includes("drift") && driftCount === 0),
  )
  row.addEventListener("click", (event) => {
    if (!(/** @type {Element} */ (event.target).closest("a, button")))
      /** @type {HTMLButtonElement} */ (row.querySelector(".node-pick")).click()
  })
  return row
}

/**
 * @param {FollowView} view
 * @param {{ number: number, url: string } | null} pullRequest
 * @returns {HTMLTableCellElement} the pull request's number as a link, or a dash
 */
const drawPullRequestCell = ({ translate }, pullRequest) =>
  createElement("td", {}, [
    pullRequest
      ? drawPullRequestLink(pullRequest, `#${pullRequest.number}`, "pr-number")
      : document.createTextNode(translate("tree.none")),
  ])

/**
 * @param {FollowView} view
 * @param {StepState[]} steps
 * @param {Record<string, string>} labelOfStep
 * @returns {HTMLElement[]} one mark per step, each saying its step and state when pointed
 */
const drawMarks = ({ translate }, steps, labelOfStep) =>
  steps.map((step) =>
    drawStepMark(
      step,
      translate("mark.title", {
        label: labelOfStep[step.id],
        state: translate(`stepState.${step.state}`),
      }),
    ),
  )

/**
 * @param {FollowView} view
 * @param {import("../../lib/computeState.mjs").LeafState} leaf
 * @returns {HTMLTableRowElement}
 */
function drawLeafRowOfTree(view, leaf) {
  const { translate, labelOfStep, agentStepIds } = view
  const driftCount = /** @type {import("../../lib/computeState.mjs").State} */ (
    view.state
  ).drift.filter((driftItem) => driftItem.leaf === leaf.id).length
  // `leaf.steps` holds the whole catalog, and the step "code" applies to every kind of
  // leaf: it is there, with facts that are {} until the leaf has a size.
  /** @type {Partial<import("../../lib/steps/code.mjs").CodeFacts>} */
  const size = /** @type {import("../../lib/computeState.mjs").StepState} */ (
    leaf.steps.find((step) => step.id === "code")
  ).facts
  // A size GitHub gave counts the excluded files: it gets no colour of a zone. A size
  // the developer accepted over the limit fails nothing: it takes the colour of a size
  // over the target, a warning.
  const sizeZone =
    leaf.lines.countedOn !== "branch"
      ? undefined
      : size.zone === "over-limit" && size.isWithinAcceptedSize
        ? "over-target"
        : size.zone
  const node = /** @type {const} */ ({ kind: "leaf", id: leaf.id })
  return makeRowOfTree(
    view,
    node,
    driftCount,
    createElement("tr", { "data-followed-leaf": leaf.id }, [
      createElement("td", {}, [
        drawNodePick(view, node, `${leaf.id} · ${leaf.title}`),
        leaf.stackedOn === null
          ? null
          : createElement("span", {
              className: "leaf-detail",
              text: translate("breakdown.stackedOn", {
                leaf: leaf.stackedOn,
              }),
            }),
        driftCount
          ? createElement("span", {
              className: "leaf-detail drift-tag",
              text: translate("tree.drift", { count: driftCount }),
            })
          : null,
      ]),
      drawPullRequestCell(view, leaf.pr),
      createElement("td", {
        className: sizeZone === undefined ? undefined : `size ${sizeZone}`,
        title:
          leaf.lines.countedOn === "pr"
            ? translate("tree.linesOfPr")
            : leaf.lines.countedOn === "branch" &&
                leaf.lines.weightedShares.length
              ? translate("tree.linesWeighted", {
                  raw: leaf.lines.rawCount,
                  shares: describeWeightedShares(
                    leaf.lines.weightedShares,
                    view.words,
                  ),
                })
              : undefined,
        text:
          leaf.lines.count === null
            ? translate("tree.estimate", { lines: leaf.lines.estimate })
            : String(leaf.lines.count),
      }),
      createElement("td", { className: "step-marks" }, [
        createElement(
          "span",
          { className: "step-group" },
          drawMarks(
            view,
            leaf.steps.filter((step) => agentStepIds.includes(step.id)),
            labelOfStep,
          ),
        ),
        createElement(
          "span",
          { className: "step-group" },
          drawMarks(
            view,
            leaf.steps.filter((step) => !agentStepIds.includes(step.id)),
            labelOfStep,
          ),
        ),
      ]),
      createElement("td", {
        className: `node-status ${leaf.status}`,
        text: describeLeafStatus(leaf, labelOfStep, translate),
      }),
    ]),
  )
}

/**
 * The row of the pull request that takes a feature branch to the main branch.
 * @param {FollowView} view
 * @param {import("../../lib/computeState.mjs").Group} group a feature branch
 * @param {NonNullable<import("../../lib/computeState.mjs").Group["integration"]>} integration
 * @returns {HTMLTableRowElement}
 */
function drawIntegrationRow(view, group, integration) {
  const { translate } = view
  const status = findIntegrationStatus(integration.steps)
  const node = /** @type {const} */ ({
    kind: "integration",
    branch: group.branch,
  })
  // An integration pull request has no drift of its own.
  const driftCount = 0
  return makeRowOfTree(
    view,
    node,
    driftCount,
    createElement(
      "tr",
      { className: "integration-row", "data-integration": group.branch },
      [
        createElement("td", {}, [
          drawNodePick(
            view,
            node,
            translate("tree.integration", {
              branch: group.branch,
              mainBranch: view.mainBranch,
            }),
          ),
        ]),
        drawPullRequestCell(view, integration.pr),
        createElement("td", { text: translate("tree.none") }),
        createElement("td", { className: "step-marks" }, [
          createElement(
            "span",
            { className: "step-group" },
            drawMarks(view, integration.steps, view.labelOfIntegrationStep),
          ),
        ]),
        createElement("td", {
          className: `node-status ${status}`,
          text: translate(`integrationStatus.${status}`),
        }),
      ],
    ),
  )
}

/**
 * Draws the tree from the view's state; nothing while the state is not known.
 * @param {FollowView} view
 */
export function drawFollowTree(view) {
  const { translate, state } = view
  getElement("follow-tree").replaceChildren(
    ...(state
      ? [
          createElement("thead", {}, [
            createElement(
              "tr",
              {},
              TREE_COLUMNS.map((column) =>
                createElement("th", {
                  scope: "col",
                  text: translate(`tree.${column}`),
                }),
              ),
            ),
          ]),
          ...state.groups.map((group) =>
            createElement("tbody", {}, [
              createElement("tr", { className: "target-branch" }, [
                createElement(
                  "th",
                  { scope: "rowgroup", colspan: String(TREE_COLUMNS.length) },
                  [
                    createElement("code", { text: group.branch }),
                    createElement("span", {
                      className: "leaf-detail",
                      text:
                        group.kind === "main"
                          ? translate("tree.mainBranch")
                          : translate("tree.featureBranch", {
                              ticket: /** @type {string} */ (group.ticket),
                            }),
                    }),
                  ],
                ),
              ]),
              ...group.leaves
                // The picked leaf stays, so that the panel always shows a row of the tree.
                .filter(
                  (leaf) =>
                    !view.filters.includes("unmerged") ||
                    (leaf.status !== "merged" && leaf.status !== "cancelled") ||
                    isSameNode(view.pickedNode, { kind: "leaf", id: leaf.id }),
                )
                .map((leaf) => drawLeafRowOfTree(view, leaf)),
              group.integration
                ? drawIntegrationRow(view, group, group.integration)
                : null,
            ]),
          ),
        ]
      : []),
  )
}

/**
 * Makes the up and down arrows move from one row of the tree to the next.
 */
export function wireTreeArrows() {
  const tree = getElement("follow-tree")
  tree.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step === undefined) return
    const pickButtons = /** @type {HTMLElement[]} */ ([
      ...tree.querySelectorAll(".node-pick"),
    ])
    const focusedPosition = pickButtons.indexOf(
      /** @type {HTMLElement} */ (document.activeElement),
    )
    pickButtons[focusedPosition + step]?.focus()
    event.preventDefault()
  })
}
