// @ts-check
// The brief of a leaf: the only context its agent gets. It is the repo's fixed text with
// its slots filled from the plan and the settings, by a script.
// The brief written at launch also gives the agent's slot and its ports.
// It also carries the developer's answers to the questions of other leaves that concern
// this one.
// TODO: the names the leaves it needs export are missing from the brief written at
// launch.
import path from "node:path"
import { doesApprovalCoverLeaf } from "./planChange.mjs"
import { fillBriefSlots } from "./briefFixed.mjs"
import { locatePlanFolder } from "./plan.mjs"
import { PR_TREE_COMMAND_SENTENCE } from "./prTreeCommand.mjs"
import { describeLineWeights } from "./countLeafLines.mjs"
import { describeAnswer } from "./describeAnswer.mjs"
import { AGENT_COMMENT_MARKER } from "./reviewComments.mjs"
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
 * @property {import("./plan.mjs").Plan | null} [approvedPlan] the plan as the developer
 *   last approved it: in a plan changed since, the brief of a leaf the change does not
 *   touch still quotes their authorization
 * @property {number} [slot] the slot of the agent, known once the leaf is launched:
 *   which of the agents running together it is, from 0
 * @property {import("./questions.mjs").Question[]} [answersToCarry] the questions other
 *   leaves' agents asked whose answer concerns this leaf: its brief carries each with
 *   the developer's answer
 * @property {string[]} [standingRules] the developer's standing rules, as their
 *   preferences give them; none when left out
 * @property {string[]} [laterDecisions] what the developer decided for the leaf since
 *   the plan was approved, each as the brief words it
 * @property {{ isMerged: boolean, branch: string | null }} [stackedOnAtLaunch] for a
 *   stacked leaf, where the leaf it is stacked on stands when it is launched: `isMerged`,
 *   its pull request is merged, so the leaf is no longer stacked and starts from its
 *   target branch; `branch`, the branch it was launched on, null when it never was
 */

/** @param {string[]} items */
const listInMarkdown = (items) => items.map((item) => `- ${item}`).join("\n")

/**
 * @param {number | undefined} slot
 * @param {import("./settings.mjs").Settings} settings
 * @returns {string[]} the sentence that gives an agent its slot and ports; none before
 *   the launch
 */
function describeSlot(slot, settings) {
  if (slot === undefined) return []
  const portsOfSlot = Object.entries(settings.agentSlots.ports).map(
    ([name, firstPort]) => `${name} ${firstPort + slot}`,
  )
  return [
    `You are the agent of slot ${slot}${portsOfSlot.length ? `: your ports are ${portsOfSlot.join(", ")}, and no other` : ""}.`,
  ]
}

/**
 * Where the leaf is written and what its PR targets.
 * @param {Pick<BriefFacts, "plan" | "leaf" | "settings" | "mainCheckout" | "stackedOnAtLaunch">} facts
 */
export function locateLeafWork({
  plan,
  leaf,
  settings,
  mainCheckout,
  stackedOnAtLaunch,
}) {
  const targetBranch = findTargetBranchOfEachLeaf(
    findTargetBranches(plan, settings),
  )[leaf.id].branch
  const parentLeaf = stackedOnAtLaunch?.isMerged
    ? undefined
    : plan.leaves.find((each) => each.id === leaf.stackedOn)
  const parentBranch =
    parentLeaf &&
    (stackedOnAtLaunch?.branch ??
      buildLeafBranchName(parentLeaf, plan.story, settings))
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
    base: parentBranch ?? `origin/${targetBranch}`,
    prBase: parentBranch ?? targetBranch,
  }
}

/**
 * What the agent types or follows to do a step each AI tool names its own way.
 * @param {Pick<BriefFacts, "plan" | "settings">} facts
 * @param {string} stepId
 */
export function nameStepForTool({ plan, settings }, stepId) {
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
  simplify: (facts) => {
    const { singleReviewerUnder } =
      /** @type {{ singleReviewerUnder?: number }} */ (
        facts.settings.steps.simplify ?? {}
      )
    return `Simplify: \`pr-tree step simplify start\`, then ${nameStepForTool(facts, "simplify")} on your diff${
      singleReviewerUnder === undefined
        ? ""
        : `; when \`pr-tree lines\` counts under ${singleReviewerUnder} lines, one reviewer that covers every angle of the step instead of one reviewer per angle, which the findings file says in its \`note\``
    }. Apply what is right, one commit per kept finding; list the skipped ones with the reason. Write the findings file and register it: \`pr-tree findings simplify <file>\`.`
  },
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
      openPr
        ? `, through ${openPr} (never a bare \`gh pr create\`), which writes its description`
        : ""
    }. The description must stay readable alone, years later: what the change does and why, and the pull requests it builds on by their number. No word of this plan in it: no leaf id, lane or wave.${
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
    "Final report: first stop every server and watcher you started. Then write the report and register it with `pr-tree report <file>`. It is your last act: your last message is the lines that command prints, and nothing more.",
}

/**
 * @param {import("./stepCatalog.mjs").LeafKind} leafKind
 * @returns {string} what a question of a leaf of that kind shows for the developer to
 *   decide from the page, as `pr-tree report` requires it, and what to try per option
 */
const describeWhatQuestionShows = (leafKind) =>
  `A question shows what it is about, for the developer to decide from the page: ${
    leafKind === "ui"
      ? 'at least one image of the screen as it is today (`pr-tree capture question <image>`, then `images`: `{ label, file }`) and one link to the design concerned (`links`: `{ label, url, "kind": "design" }`)'
      : "at least one text in `excerpts` (`{ label, text }`): the code concerned, a route's answer before and after, the output of a test or of a command"
  }; \`pr-tree report\` refuses it otherwise. Other links (a code line, a PR thread, a ticket) go in \`links\`. When an option takes a few lines to try, try it, attach ${
    leafKind === "ui"
      ? "an image of the screen it gives"
      : "an excerpt of what it gives"
  } with the option's index in \`option\`, then undo the trial: none of it stays in your commits.`

/**
 * @param {BriefFacts} facts
 * @returns {string} the brief of the leaf, in Markdown
 */
export function buildBrief(facts) {
  const { plan, leaf, settings, mainCheckout, briefFixed, slot } = facts
  const answersToCarry = facts.answersToCarry ?? []
  const work = locateLeafWork(facts)
  const describeLeaf = (/** @type {import("./plan.mjs").Leaf} */ each) =>
    `${each.id} « ${each.title} »`
  const leavesOfSameWave = plan.leaves.filter(
    (each) => each.wave === leaf.wave && each !== leaf,
  )
  const neededLeaves = plan.leaves.filter((each) =>
    leaf.needs.includes(each.id),
  )
  // One line per other leaf, so that an agent that needs one of these files can name
  // its owner in its report. A file this leaf owns too is not forbidden to it.
  const filesOfOtherLeaves = plan.leaves
    .filter((each) => each !== leaf)
    .map((each) => ({
      owner: each,
      paths: [...new Set(each.owns.map((owned) => owned.path))].filter(
        (ownedPath) => !leaf.owns.some((owned) => owned.path === ownedPath),
      ),
    }))
    .filter(({ paths }) => paths.length > 0)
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
      ...describeSlot(slot, settings),
      PR_TREE_COMMAND_SENTENCE,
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
      ...(answersToCarry.length
        ? [
            "",
            "Decided by the developer, from questions other leaves raised:",
            listInMarkdown(
              answersToCarry.map(
                (question) =>
                  `« ${question.text} » → « ${describeAnswer(question)} » (asked by the leaf ${question.leaf})`,
              ),
            ),
          ]
        : []),
    ].join("\n"),
    leaf: [
      `${leaf.ticket} « ${leaf.title} »`,
      "",
      // A story without a ticket has a slug in its place, which an agent would not
      // take for what the repo's rules call a ticket.
      `Where the repo's rules ask for a ticket (a commit's subject, the pull request's title), write \`${leaf.ticket}\`.`,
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
        filesOfOtherLeaves.length
          ? filesOfOtherLeaves.map(
              ({ owner, paths }) =>
                `of the leaf ${owner.id}: ${paths.map((ownedPath) => `\`${ownedPath}\``).join(", ")}`,
            )
          : ["no other leaf owns a file"],
      ),
      "",
      `Size: aim under ${lineTarget} added or modified lines${
        settings.lineCap.excluded.length
          ? ` (${settings.lineCap.excluded.join(", ")} left out)`
          : ""
      }${
        describeLineWeights(settings.lineCap.weights)
          ? `, weighted: ${describeLineWeights(settings.lineCap.weights)}`
          : ""
      }; about ${leaf.estimateLines} are expected. Between ${lineTarget} and ${lineLimit}: cut the leaf yourself if the cut is evident, otherwise go on and say in the report why not. Over ${lineLimit}: stop and report. \`pr-tree lines\` prints the count.`,
    ].join("\n"),
    standingRules: listInMarkdown(
      facts.standingRules?.length
        ? facts.standingRules
        : ["The developer gave no standing rule."],
    ),
    decided: listInMarkdown(
      leaf.decided.length || facts.laterDecisions?.length
        ? [...leaf.decided, ...(facts.laterDecisions ?? [])]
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
      plan.approval &&
      doesApprovalCoverLeaf({
        plan,
        approvedPlan: facts.approvedPlan ?? null,
        leafId: leaf.id,
      })
        ? [
            `On ${plan.approval.at} the developer approved this: « ${plan.approval.authorization} »`,
            `This is the developer's own message. So you may commit, push \`${work.branch}\`, open its draft PR, post the self-review, reply to and resolve its threads${
              leaf.kind === "ui" ? ", and put captures in its description" : ""
            }. A skill that asks for the developer's OK for one of these has it here.`,
          ].join("\n")
        : "The developer did not approve this leaf as it is: their authorization is written here when they do. Until then, do not start.",
    forbidden:
      "Forbidden: merging; marking the PR ready for review; pushing any other branch; force-push; `git stash`; writing in the main checkout except through `pr-tree`; touching a file another leaf owns; the issue tracker; the design tool. If a skill still refuses without the developer, do not insist: write the exact command in `heldBack` of the report.",
    whenInDoubt: [
      "Stop at that point, finish what the doubt does not affect, and report the question with a title of a few words that names what is to decide, and 2 to 4 concrete options, the one you recommend first. A case the design does not draw is such a doubt.",
      describeWhatQuestionShows(leaf.kind),
    ].join(" "),
    reportFormat:
      "The fields of the report file: the PR's URL; the size; the files touched; the exported names with their signatures; the test names; the result of each check; the findings of the simplify step and of the review, applied and skipped; every lockfile change to a package this leaf does not own; the existing files touched outside what the leaf owns; the choices this brief did not settle and what you chose; the open questions with their options and what each shows; what slowed you down or what this brief got wrong, one line each.",
  })
}

/**
 * @param {string[]} decidedAfterFirstBrief what the developer decided for a leaf after
 *   its first agent was started, each as a brief words it
 * @returns {string[]} the lines of the section that gives them to a later agent of the
 *   leaf, after a blank line; none when nothing was decided
 */
const describeWhatWasDecidedAfterFirstBrief = (decidedAfterFirstBrief) =>
  decidedAfterFirstBrief.length
    ? [
        "",
        "## Decided since the leaf's first brief, don't reopen",
        "",
        "The developer decided this for the leaf after its first agent was started: the first brief does not have it, and it holds for you.",
        "",
        listInMarkdown(decidedAfterFirstBrief),
      ]
    : []

/**
 * The brief of an agent that replaces one stopped before it finished: it goes on with
 * that agent's work, from the brief that agent received and from what it left.
 * @param {object} facts
 * @param {{ key: string }} facts.story
 * @param {import("./plan.mjs").Leaf} facts.leaf
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {string} facts.whyAgentStopped in the orchestrator's words
 * @param {string} facts.briefOfWorkFile the brief that holds the work the stopped agent
 *   was on
 * @param {string[]} facts.stepsAsReadNow one line per step of the leaf, with its state
 *   when the brief is written
 * @param {string[]} facts.decidedAfterFirstBrief what the developer decided for the
 *   leaf after its first agent was started, each as a brief words it
 * @param {string | null} facts.pullRequestUrl the leaf's pull request; null without one
 * @param {string} facts.worktree the leaf's worktree
 * @param {string} facts.branch the leaf's branch
 * @param {string} facts.base the ref the leaf's branch was created from
 * @param {number} facts.slot the slot of the stopped agent, which the new one keeps
 * @returns {string} in Markdown
 */
export const buildReplacementBrief = ({
  story,
  leaf,
  settings,
  whyAgentStopped,
  briefOfWorkFile,
  stepsAsReadNow,
  decidedAfterFirstBrief,
  pullRequestUrl,
  worktree,
  branch,
  base,
  slot,
}) =>
  [
    `You go on with the leaf ${leaf.id} « ${leaf.title} » of the story ${story.key}, in place of an agent that stopped before it finished: « ${whyAgentStopped} ». Its pull request: ${pullRequestUrl ?? "none yet"}.`,
    "",
    "## What to do",
    "",
    `The work is the one of the brief that agent received: \`${briefOfWorkFile}\`. Read it whole first: its rules, its steps and what it says the developer authorized hold for you.`,
    "",
    "Then read what the agent left, before you write anything:",
    "",
    listInMarkdown([
      "`git status`: a change that is not committed is work the agent had in hand. Read it, keep what holds and commit it as the brief asks; discard nothing you did not read.",
      `\`git log ${base}..HEAD\`: the leaf's commits so far.`,
    ]),
    "",
    "Go on from there: finish each step of that brief that is not done, and do again nothing that is.",
    "",
    "## The leaf's steps, as pr-tree reads them now",
    "",
    "The leaf's whole checklist: the steps that brief gives its agent are yours, the others are the orchestrator's and the developer's.",
    "",
    listInMarkdown(stepsAsReadNow),
    ...describeWhatWasDecidedAfterFirstBrief(decidedAfterFirstBrief),
    "",
    "## Where",
    "",
    listInMarkdown([
      `Worktree: \`${worktree}\`, branch \`${branch}\`. Work ONLY there.`,
      ...describeSlot(slot, settings),
      PR_TREE_COMMAND_SENTENCE,
    ]),
    "",
  ].join("\n")

/**
 * The brief of a follow-up: an agent takes up a leaf whose first agent finished. Its
 * steps end with the run of the leaf's checks.
 * @param {object} facts
 * @param {{ key: string }} facts.story
 * @param {import("./plan.mjs").Leaf} facts.leaf
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {string} facts.whatToDo what the follow-up is for, in the orchestrator's words
 * @param {import("./questions.mjs").Question | null} facts.answeredQuestion the
 *   question whose answer the follow-up applies; null when it applies none
 * @param {string[]} facts.decidedAfterFirstBrief what the developer decided for the
 *   leaf after its first agent was started, each as a brief words it: the first brief
 *   does not hold it
 * @param {string | null} facts.pullRequestUrl the leaf's pull request; null without one
 * @param {string} facts.worktree the leaf's worktree
 * @param {string} facts.branch the leaf's branch
 * @param {number} facts.slot the slot of the follow-up's agent
 * @param {string} facts.firstBriefFile the brief the leaf's first agent received
 * @param {{ nameInTool: string, endedOn: string } | null} facts.reviewToAddTo the
 *   leaf's review a follow-up adds to: what its agent runs for a review, and the commit
 *   the last accepted one ended on; null for a leaf without a review step, or whose
 *   review was never accepted
 * @returns {string} in Markdown
 */
export const buildFollowUpBrief = ({
  story,
  leaf,
  settings,
  whatToDo,
  answeredQuestion,
  decidedAfterFirstBrief,
  pullRequestUrl,
  worktree,
  branch,
  slot,
  firstBriefFile,
  reviewToAddTo,
}) =>
  [
    `You take up the leaf ${leaf.id} « ${leaf.title} » of the story ${story.key}, whose agent finished. Its pull request: ${pullRequestUrl ?? "none yet"}.`,
    "",
    "## What to do",
    "",
    whatToDo,
    ...(answeredQuestion
      ? [
          "",
          `The question the leaf's agent asked: « ${answeredQuestion.text} »`,
          `The developer's answer: « ${describeAnswer(answeredQuestion)} »`,
          ...(answeredQuestion.thread
            ? [
                `Reply with what you did in the thread left open for it, then resolve it: ${answeredQuestion.thread}`,
              ]
            : []),
        ]
      : []),
    ...describeWhatWasDecidedAfterFirstBrief(decidedAfterFirstBrief),
    "",
    "## Where",
    "",
    listInMarkdown([
      `Worktree: \`${worktree}\`, branch \`${branch}\`. Work ONLY there.`,
      ...describeSlot(slot, settings),
      PR_TREE_COMMAND_SENTENCE,
      `The brief the leaf's first agent received holds the rules, which hold for you too. Read it first: \`${firstBriefFile}\`.`,
    ]),
    "",
    "## Steps",
    "",
    ...[
      "One commit per change, then push.",
      ...(reviewToAddTo
        ? [
            `Review of your own commits only: \`pr-tree step review start\`, then ${reviewToAddTo.nameInTool} from inside the worktree, with the diff from \`${reviewToAddTo.endedOn}\` (where the leaf's last review ended) to your last commit as explicit target. A change of a few lines takes one reviewer, not a whole pass. One commit per kept finding. Write a findings file that holds your findings only, its \`target.base\` being \`${reviewToAddTo.endedOn}\`, and register it: \`pr-tree findings review <file>\` adds them to the leaf's earlier ones.`,
          ]
        : []),
      `Reply in the PR threads you settle, each reply starting with « ${AGENT_COMMENT_MARKER} », and resolve them.`,
      `Only when a question is left for the developer: write a report that asks it, with a title of a few words that names what is to decide, and register it with \`pr-tree report <file>\`. ${describeWhatQuestionShows(leaf.kind)}`,
      // Last, whatever the follow-up is for: the leaf's step "checks" is done only by a
      // run on the branch's last commit.
      "Checks, last, on your last commit: `pr-tree run checks`, then `pr-tree gate`. A commit made afterwards asks for them again.",
    ].map((step, stepIndex) => `${stepIndex + 1}. ${step}`),
    "",
  ].join("\n")
