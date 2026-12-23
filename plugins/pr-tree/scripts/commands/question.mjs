// @ts-check
// pr-tree question: the questions the leaves' agents asked the developer.
// - question answer <story> <id> (--option <position from 0> | --words "<words>"):
//   records an answer the developer gave in the chat, as the page does when they answer
//   there.
// - question apply <story> <id> --how <how> [--ref <ref>] [--leaf <leaf>]: records how
//   the orchestrator acted on an answer, and consumes the answer in the inbox.
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { buildStateReader } from "../lib/factsOfPlan.mjs"
import { consumeInboxItem, keepGivenItems } from "../lib/inbox.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import {
  applyAnswer,
  HOWS_APPLIED,
  listApplyProblems,
  readQuestions,
} from "../lib/questions.mjs"

/** @type {import("../cli.mjs").Command} */
export const questionAnswerCommand = {
  usage:
    'pr-tree question answer <story> <question> (--option <position from 0> | --words "<the developer\'s words>")',
  argumentCount: 2,
  options: ["option", "words"],
  async run([story, question], { currentFolder, homeFolder, print, options }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const { option, words } = options
    if (option !== undefined && !/^\d+$/.test(option))
      throw new CommandFailure(
        `An option is named by its position, from 0: "${option}" is none.`,
        EXIT_CODE_NOT_USABLE,
      )
    await keepGivenItems({
      itemsAsGiven: [
        {
          type: "answer",
          question,
          ...(option !== undefined && { option: Number(option) }),
          ...(words !== undefined && { words }),
        },
      ],
      via: "chat",
      settings,
      planFolder,
      plan,
      readState: buildStateReader({
        mainCheckout,
        planFolder,
        plan,
        settings,
        homeFolder,
      }),
    })
    print(
      `The answer to the question ${question} is kept. Next: act on it, then say how with pr-tree question apply ${story} ${question} --how <how>.`,
    )
  },
}

/**
 * What each way of applying an answer says was done, after "The answer to … is applied: ".
 * @type {Record<import("../lib/questions.mjs").HowApplied, (done: { ref?: string, leaf?: string }) => string>}
 */
const WHAT_WAS_DONE = {
  commit: ({ ref }) => `by the commit ${ref}`,
  "no-change": () => "it asks for no change",
  "new-leaf": ({ leaf }) =>
    `its work goes to the leaf ${leaf}, added to the plan`,
  "designer-asked": () =>
    "the designer is asked, and the question is open for the answer that will come back",
  "brief-note": ({ leaf }) =>
    `the brief of the leaf ${leaf} will carry it at its launch`,
  "asked-back": () =>
    "it asked something back, and the question is open for the option the developer will pick",
}

/** @type {import("../cli.mjs").Command} */
export const questionApplyCommand = {
  usage: `pr-tree question apply <story> <question> --how <${HOWS_APPLIED.join("|")}> [--ref <commit>] [--leaf <leaf>]`,
  argumentCount: 2,
  options: ["how", "ref", "leaf"],
  run([story, questionId], { currentFolder, print, options }) {
    const { planFolder, plan } = openStoryPlan(currentFolder, story)
    const question = readQuestions(planFolder).find(
      (each) => each.id === questionId,
    )
    failOnProblems(
      `Nothing is recorded for the question ${questionId} of ${story}`,
      listApplyProblems({
        question,
        asked: options,
        leafIdsOfPlan: plan.leaves.map((leaf) => leaf.id),
        launchedLeafIds: readLaunches(planFolder).map((launch) => launch.leaf),
      }),
      EXIT_CODE_NOT_USABLE,
    )
    const how = /** @type {import("../lib/questions.mjs").HowApplied} */ (
      options.how
    )
    const needsLeaf = how === "new-leaf" || how === "brief-note"
    const done = {
      ...(how === "commit" && { ref: options.ref }),
      ...(needsLeaf && { leaf: options.leaf }),
    }
    const now = new Date().toISOString()
    applyAnswer(planFolder, questionId, { at: now, how, ...done })
    // The answer reached the orchestrator through the inbox: applied, it is consumed.
    consumeInboxItem(
      planFolder,
      /** @type {{ answer: { inboxItem: string } }} */ (
        /** @type {unknown} */ (question)
      ).answer.inboxItem,
      now,
    )
    print(
      `The answer to the question ${questionId} is applied: ${WHAT_WAS_DONE[how](done)}.`,
    )
  },
}
