// @ts-check
// plan.md: the approved plan as a text, written when the developer approves it. It is
// what a person or a later step reads to know what was agreed, without the JSON.
import { listWaves } from "./plan.mjs"
import { joinOrNone } from "./shape.mjs"
import { findTargetBranches } from "./targetBranches.mjs"

/** The file the approved plan is written in as a text, in the plan folder. */
export const PLAN_SUMMARY_FILE = "plan.md"

/** @type {Record<import("./targetBranches.mjs").TargetReason, string>} */
const WHY_THIS_TARGET = {
  story: "the branch of the story, where the plan sends every leaf",
  "sub-task-with-several-leaves":
    "the branch of a sub-task that has several leaves",
  "story-branch": "the branch of the story: every sub-task has a single leaf",
  main: "the main branch, for the leaves that would be alone on a feature branch",
}

/**
 * @param {string} text
 * @returns {string} the text as a cell of a Markdown table holds it: a "|" would end the cell
 */
const escapeTableCell = (text) => text.replaceAll("|", "\\|")

/**
 * @param {import("./plan.mjs").Leaf} leaf
 * @returns {string[]} the lines of the leaf's section
 */
const describeLeaf = (leaf) => [
  `### ${leaf.id} — ${leaf.title}`,
  "",
  leaf.purpose,
  "",
  "| Field | Value |",
  "| --- | --- |",
  `| Ticket | ${escapeTableCell(leaf.ticket)} |`,
  `| Kind | ${leaf.kind} |`,
  `| Package | ${escapeTableCell(leaf.package)} |`,
  `| Lane | ${escapeTableCell(leaf.lane)} |`,
  `| Written by | ${leaf.writtenBy ?? "agent"} |`,
  `| Wave | ${leaf.wave} |`,
  `| Needs | ${joinOrNone(leaf.needs)} |`,
  `| Stacked on | ${leaf.stackedOn ?? "nothing"} |`,
  `| Estimate | ${leaf.estimateLines} lines |`,
  `| Exclusive resources | ${joinOrNone(leaf.uses)} |`,
  `| Smoke command | ${leaf.smokeRun ? `\`${escapeTableCell(leaf.smokeRun)}\`` : "none"} |`,
  `| No-regression proof | ${leaf.regressionProof ? "before / after captures with their pixel diff" : "not asked"} |`,
  `| Decided by | ${leaf.decidedBy ?? "the plan"} |`,
  "",
  `Done when: ${leaf.doneWhen}`,
  "",
  "Files it owns:",
  ...leaf.owns.map((owned) => `- \`${owned.path}\` (${owned.change})`),
  "",
  `Tests expected: ${joinOrNone(leaf.tests)}`,
  "",
  `Context: ${leaf.context}`,
  ...(leaf.decided.length
    ? [
        "",
        "Decided, not to reopen:",
        ...leaf.decided.map((each) => `- ${each}`),
      ]
    : []),
  ...(leaf.specs
    ? [
        "",
        `Specs: \`${leaf.specs.file}\`, sections ${leaf.specs.components.join(", ")}${
          leaf.specs.designLinks.length
            ? `; design: ${leaf.specs.designLinks.join(", ")}`
            : ""
        }`,
      ]
    : []),
  ...(leaf.sourceToCopy
    ? [
        "",
        `Source to copy: \`${leaf.sourceToCopy.ref}\`; left out: ${joinOrNone(leaf.sourceToCopy.leaveOut)}`,
        ...leaf.sourceToCopy.knownDefects.map(
          ({ defect, fix }) => `- known defect: ${defect} → ${fix}`,
        ),
      ]
    : []),
  "",
]

/**
 * @param {import("./plan.mjs").Plan & { approval: import("./plan.mjs").Approval }} plan
 *   an approved plan
 * @param {import("./settings.mjs").Settings} settings
 * @returns {string} plan.md, in Markdown
 */
export function buildPlanSummary(plan, settings) {
  const { approval } = plan
  const { fingerprint } = approval
  return [
    `# Plan — ${plan.story.key}: ${plan.story.title}`,
    "",
    `Approved by the developer on ${approval.at}, in the ${approval.via}. Built on commit ${fingerprint.gitCommit}; specs: ${joinOrNone(fingerprint.specs.map((specs) => specs.file))}.`,
    "",
    `Authorization, in the developer's own words: « ${approval.authorization} »`,
    ...(approval.changes?.length
      ? [
          "",
          `Changes of the plan approved since, the authorization kept: ${approval.changes
            .map(
              (change) =>
                `on ${change.at}, in the ${change.via} (${joinOrNone(change.leaves)})`,
            )
            .join("; ")}.`,
        ]
      : []),
    "",
    "## Settings of the plan",
    "",
    `- tool: ${plan.settings.tool}`,
    `- line target: ${plan.settings.lineTarget}; line limit: ${plan.settings.lineLimit}`,
    `- hand-over: ${plan.settings.handover}`,
    `- a review is quick under ${plan.settings.quickReviewUnder} lines; the orchestrator writes a leaf under ${plan.settings.orchestratorLeafUnder} estimated lines`,
    "",
    "## Decisions of the developer",
    "",
    ...(plan.developerDecisions.length
      ? plan.developerDecisions.map((decision) => `- ${decision}`)
      : ["- none"]),
    "",
    ...(plan.questions.length
      ? [
          "## Questions the developer answered",
          "",
          ...plan.questions.map(
            (question) =>
              `- ${question.text} → ${question.options[/** @type {number} */ (question.answer)]}`,
          ),
          "",
        ]
      : []),
    ...findTargetBranches(plan, settings).flatMap((targetBranch) => [
      `## Target \`${targetBranch.branch}\``,
      "",
      `Why: ${WHY_THIS_TARGET[targetBranch.reason]}.`,
      "",
      ...plan.leaves
        .filter((leaf) => targetBranch.leafIds.includes(leaf.id))
        .flatMap(describeLeaf),
    ]),
    "## Waves, as proposed",
    "",
    ...listWaves(plan).map(
      (wave) =>
        `- wave ${wave}: ${plan.leaves
          .filter((leaf) => leaf.wave === wave)
          .map((leaf) => `${leaf.id} ${leaf.title}`)
          .join("; ")}`,
    ),
    "",
    "The developer picks each wave when it is launched: the pick is what counts.",
    "",
  ].join("\n")
}
