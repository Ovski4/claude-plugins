// @ts-check
// The brief of a leaf: the only context its agent gets. It is the repo's fixed text with
// its slots filled from the plan and the settings, by a script.
// The brief written at launch also gives the agent's slot and its ports.
// TODO: the names the leaves it needs export, and the notes left by the developer's
// answers, are missing from the brief written at launch: they come with the questions.
import path from "node:path"
import { findApprovalState } from "./approval.mjs"
import { fillBriefSlots } from "./briefFixed.mjs"
import { locatePlanFolder } from "./plan.mjs"
import { PROMPTS_FOLDER } from "./settings.mjs"
import { isSelfReviewRequired, listStepsOfLeaf } from "./stepCatalog.mjs"
import {
  buildLeafBranchName,
  findTargetBranches,
  findTargetBranchOfEachLeaf,
} from "./targetBranches.mjs"

/**
 * @typedef {object} BriefFacts what a brief is written from
 * @property {import("./plan.mjs").Plan} plan
 * @property {import("./plan.mjs").Leaf} leaf a leaf of the plan
 * @property {import("./settings.mjs").Settings} settings
 * @property {string} mainCheckout the absolute path of the repo's main checkout
 * @property {string} briefFixed the fixed text, with its slots
 * @property {number} [slot] the slot of the agent, known once the leaf is launched:
 *   which of the agents running together it is, from 0
 */

/** @param {string[]} items */
const listInMarkdown = (items) => items.map((item) => `- ${item}`).join("\n")

/**
 * Where the leaf is written and what its PR targets.
 * @param {Pick<BriefFacts, "plan" | "leaf" | "settings" | "mainCheckout">} facts
 */
export function locateLeafWork({ plan, leaf, settings, mainCheckout }) {
  const targetBranch = findTargetBranchOfEachLeaf(
    findTargetBranches(plan, settings),
  )[leaf.id].branch
  const parentLeaf = plan.leaves.find((each) => each.id === leaf.stackedOn)
  return {
    worktree: path.join(
      mainCheckout,
      settings.worktreesFolder,
      `${plan.story.key}-${leaf.slug}`,
    ),
    branch: buildLeafBranchName(leaf, plan.story, settings),
    targetBranch,
    parentLeaf,
    // A stacked leaf starts from the branch of the leaf it is stacked on, and its PR
    // targets that branch until the parent's PR is merged.
    base: parentLeaf
      ? buildLeafBranchName(parentLeaf, plan.story, settings)
      : `origin/${targetBranch}`,
    prBase: parentLeaf
      ? buildLeafBranchName(parentLeaf, plan.story, settings)
      : targetBranch,
  }
}

/**
 * What the agent types or follows to do a step each AI tool names its own way.
 * @param {BriefFacts} facts
 * @param {string} stepId
 */
function nameStepForTool({ plan, settings }, stepId) {
  const nameInTool = settings.tools[plan.settings.tool]?.steps[stepId]
  return nameInTool
    ? `\`${nameInTool}\``
    : `the prompt \`${PROMPTS_FOLDER}/${stepId}.md\``
}

/**
 * One instruction per step the agent does, each with the command that records it.
 * @type {Record<string, (facts: BriefFacts, work: ReturnType<typeof locateLeafWork>) => string>}
 */
const INSTRUCTION_OF_STEP = {
  setup: () => "Setup: `pr-tree run setup`.",
  "captures-before": () =>
    '"Before" captures of the existing screens, BEFORE editing any file: `pr-tree capture before <folder>`.',
  code: ({ settings }) => {
    const { commitPattern, forbiddenTrailers = [] } =
      /** @type {{ commitPattern?: string, forbiddenTrailers?: string[] }} */ (
        settings.steps.code ?? {}
      )
    return [
      "Code and tests. One commit per task",
      commitPattern ? `, its subject matching \`${commitPattern}\`` : "",
      ", the why in the body.",
      ...forbiddenTrailers.map((trailer) => ` No \`${trailer}\` trailer.`),
      " No two commits with the same subject.",
    ].join("")
  },
  checks: () => "Checks: `pr-tree run checks`.",
  smoke: ({ leaf }) =>
    `Smoke run: \`pr-tree run smoke\`, which runs \`${leaf.smokeRun}\`.`,
  simplify: (facts) =>
    `Simplify: \`pr-tree step simplify start\`, then ${nameStepForTool(facts, "simplify")} on your diff. Apply what is right, one commit per kept finding; list the skipped ones with the reason. Write the findings file and register it: \`pr-tree findings simplify <file>\`.`,
  review: (facts, { base }) => {
    const reviewModel =
      facts.settings.tools[facts.plan.settings.tool]?.models?.review
    return `Review: \`pr-tree step review start\`, then ${nameStepForTool(facts, "review")}, from inside the worktree, with the diff against \`${base}\` as explicit target${
      reviewModel
        ? `, and each reviewer you start on the model \`${reviewModel}\``
        : ""
    }. Same rules as for the simplify step. Register the findings file: \`pr-tree findings review <file>\`.`
  },
  pr: ({ plan, settings }, { prBase }) => {
    const openPr = settings.tools[plan.settings.tool]?.openPr
    return `Draft PR. If you committed since the last run of the checks, run them again; then \`pr-tree gate\`. Open the PR as a DRAFT with base \`${prBase}\`${
      openPr ? `, through ${openPr} (never a bare \`gh pr create\`)` : ""
    }.${
      isSelfReviewRequired(settings.steps)
        ? " Let the self-review be posted on the PR. For each valid finding: one commit, a reply in its thread (fixed how, or why not), then resolve the thread. A thread stays open only when it holds a question for the developer."
        : ""
    } Never link or mention a local-only file (plans, inventories, specs) in the PR.`
  },
  "captures-pr": ({ plan, settings }) => {
    const screenshots = settings.tools[plan.settings.tool]?.screenshots
    return `Captures in the PR's description${
      screenshots ? `, through ${screenshots}` : ""
    }, without asking: the developer's authorization below covers it.`
  },
  report: () =>
    "Final report: write it and register it with `pr-tree report <file>`. It is your last act.",
}

/**
 * @param {BriefFacts} facts
 * @returns {string} the brief of the leaf, in Markdown
 */
export function buildBrief(facts) {
  const { plan, leaf, settings, mainCheckout, briefFixed, slot } = facts
  const work = locateLeafWork(facts)
  const portsOfSlot = Object.entries(settings.agentSlots.ports).map(
    ([name, firstPort]) => `${name} ${firstPort + (slot ?? 0)}`,
  )
  const describeLeaf = (/** @type {import("./plan.mjs").Leaf} */ each) =>
    `${each.id} « ${each.title} »`
  const leavesOfSameWave = plan.leaves.filter(
    (each) => each.wave === leaf.wave && each !== leaf,
  )
  const neededLeaves = plan.leaves.filter((each) =>
    leaf.needs.includes(each.id),
  )
  const pathsOfOtherLeaves = [
    ...new Set(
      plan.leaves
        .filter((each) => each !== leaf)
        .flatMap((each) => each.owns.map((owned) => owned.path)),
    ),
  ].filter((ownedPath) => !leaf.owns.some((owned) => owned.path === ownedPath))
  const { lineTarget, lineLimit } = plan.settings
  const { sourceToCopy, specs } = leaf
  const stepsOfAgent = listStepsOfLeaf(leaf, settings.steps).filter(
    (step) => step.doneBy === "agent",
  )

  return fillBriefSlots(briefFixed, {
    intro: [
      `You write ONE leaf of the story ${plan.story.key} (${plan.story.title}) and deliver it as a draft PR.`,
      ...(leavesOfSameWave.length
        ? [
            `Other leaves are written at the same time, in other worktrees: ${leavesOfSameWave.map(describeLeaf).join(", ")}.`,
          ]
        : []),
      "You cannot ask questions mid-way: when in doubt, stop at that point, finish what the doubt does not affect, and report the question with its options.",
    ].join("\n"),
    where: listInMarkdown([
      `Worktree: \`${work.worktree}\`, branch \`${work.branch}\`, created from \`${work.base}\`. Work ONLY there.`,
      `Never touch the main checkout \`${mainCheckout}\`, except through the \`pr-tree\` command and to read the files this brief lists. Never \`git stash\`.`,
      work.parentLeaf
        ? `Your PR is STACKED: its base is \`${work.prBase}\`, the branch of the leaf ${describeLeaf(work.parentLeaf)}, whose PR is not merged yet, so that your PR's diff shows only your work. The orchestrator retargets it to \`${work.targetBranch}\` once that PR is merged.`
        : `The PR targets \`${work.targetBranch}\`.`,
      ...(slot === undefined
        ? []
        : [
            `You are the agent of slot ${slot}${portsOfSlot.length ? `: your ports are ${portsOfSlot.join(", ")}, and no other` : ""}.`,
          ]),
    ]),
    context: [
      leaf.context,
      ...(neededLeaves.length
        ? [
            "",
            "Already on your base branch, the work of the leaves this one needs:",
            listInMarkdown(neededLeaves.map(describeLeaf)),
          ]
        : []),
    ].join("\n"),
    leaf: [
      `${leaf.ticket} « ${leaf.title} »`,
      "",
      `Done when: « ${leaf.doneWhen} »`,
      "",
      leaf.purpose,
      "",
      "Files you own:",
      listInMarkdown(
        leaf.owns.map((owned) => `\`${owned.path}\` (${owned.change})`),
      ),
      "",
      "Tests expected:",
      listInMarkdown(leaf.tests.length ? leaf.tests : ["none"]),
      ...(sourceToCopy
        ? [
            "",
            `Source to copy: \`${sourceToCopy.ref}\`. Leave out: ${sourceToCopy.leaveOut.join(", ") || "nothing"}.`,
            ...(sourceToCopy.knownDefects.length
              ? [
                  "That source has these defects; do not copy them:",
                  ...sourceToCopy.knownDefects.map(
                    ({ defect, fix }, defectIndex) =>
                      `${defectIndex + 1}. ${defect} → ${fix}`,
                  ),
                ]
              : []),
          ]
        : []),
      "",
      "Files you must NOT create or edit (if one needs a change, stop and report):",
      listInMarkdown(
        pathsOfOtherLeaves.length
          ? pathsOfOtherLeaves.map((ownedPath) => `\`${ownedPath}\``)
          : ["no other leaf owns a file"],
      ),
      "",
      `Size: aim under ${lineTarget} added or modified lines${
        settings.lineCap.excluded.length
          ? ` (${settings.lineCap.excluded.join(", ")} left out)`
          : ""
      }; about ${leaf.estimateLines} are expected. Between ${lineTarget} and ${lineLimit}: cut the leaf yourself if the cut is evident, otherwise go on and say in the report why not. Over ${lineLimit}: stop and report. \`pr-tree lines\` prints the count.`,
    ].join("\n"),
    decided: listInMarkdown(
      leaf.decided.length
        ? leaf.decided
        : ["Nothing was decided ahead for this leaf."],
    ),
    regressionProof: leaf.regressionProof
      ? "You change a shared component: the PR carries before / after captures with their pixel diff."
      : "",
    design: specs
      ? [
          "## Design (follow the drawing)",
          "",
          ...(specs.designLinks.length
            ? [`Design links: ${specs.designLinks.join(", ")}`]
            : []),
          `Approved specs, for reading only: \`${path.join(locatePlanFolder(mainCheckout, plan.story.key), specs.file)}\`, sections ${specs.components.join(", ")}.`,
          "A case the drawing does not cover, or a review finding that departs from it: do not apply it. Report it as a question, with a draft comment for the designer.",
        ].join("\n")
      : "",
    steps: stepsOfAgent
      .map(
        (step, stepIndex) =>
          `${stepIndex + 1}. ${INSTRUCTION_OF_STEP[step.id](facts, work)}`,
      )
      .join("\n"),
    gate: "Run `pr-tree gate` before opening the PR. Do not open the PR if it fails.",
    authorization:
      plan.approval && findApprovalState(plan) === "approved"
        ? [
            `On ${plan.approval.at} the developer approved this: « ${plan.approval.authorization} »`,
            `This is the developer's own message. So you may commit, push \`${work.branch}\`, open its draft PR, post the self-review, reply to and resolve its threads${
              leaf.kind === "ui" ? ", and put captures in its description" : ""
            }. A skill that asks for the developer's OK for one of these has it here.`,
          ].join("\n")
        : "The plan is not approved as it is: the developer's authorization is written here when they approve it. Until then, do not start.",
    forbidden:
      "Forbidden: merging; marking the PR ready for review; pushing any other branch; force-push; `git stash`; writing in the main checkout except through `pr-tree`; touching a file another leaf owns; the issue tracker; the design tool. If a skill still refuses without the developer, do not insist: write the exact command in `heldBack` of the report.",
    whenInDoubt:
      "Stop at that point, finish what the doubt does not affect, and report the question with 2 to 4 concrete options, the one you recommend first. A case the design does not draw is such a doubt.",
    reportFormat:
      "The fields of the report file: the PR's URL; the size; the files touched; the exported names with their signatures; the test names; the result of each check; the findings of the simplify step and of the review, applied and skipped; every lockfile change to a package this leaf does not own; the existing files touched outside what the leaf owns; the choices this brief did not settle and what you chose; the open questions with their options; what slowed you down or what this brief got wrong, one line each.",
  })
}
