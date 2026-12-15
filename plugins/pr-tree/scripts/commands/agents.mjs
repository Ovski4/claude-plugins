// @ts-check
// pr-tree agents <how many>: sets how many agents may work at the same time on any plan
// of this clone, in its preferences. It holds from the next launch on: the agents
// already at work finish, even above a lower number.
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import { writeAgentsAtATime } from "../lib/settings.mjs"

/** @type {import("../cli.mjs").Command} */
export const agentsCommand = {
  usage: "pr-tree agents <how many at the same time>",
  argumentCount: 1,
  run([howMany], { currentFolder, print }) {
    const agentsAtATime = writeAgentsAtATime(
      findMainCheckout(currentFolder),
      // Digits only: "1e1" or "0x10" is a typo, not 10 or 16 agents.
      /^\d+$/.test(howMany) ? Number(howMany) : null,
    )
    print(
      `At most ${agentsAtATime} agent(s) work at the same time on any plan of this clone, from the next launch on: the agents already at work finish.`,
    )
  },
}
