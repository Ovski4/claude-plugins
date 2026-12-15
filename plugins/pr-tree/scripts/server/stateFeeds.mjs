// @ts-check
// The state of each story as the server hands it out: computed again at a steady pace
// while a page listens to the story, and pushed to the pages each time it changes. The
// server keeps nothing else: a state is always computed from the plan folder, Git and
// GitHub, so that killing the server loses nothing.
// TODO: the plan folder is read again at each tick and is not watched, so a change
// shows after one tick at most.
import { hashJsonValue } from "../lib/approval.mjs"
import { computeStateOfStory } from "./stateOfStory.mjs"

/** @typedef {import("./stateOfStory.mjs").StateOrProblem} StateOrProblem */
/**
 * @typedef {(eventName: "state" | "problem" | "heartbeat", data: object) => void} SendEvent
 * What sends one event to one page. `state`: the story's state, at first and after each
 * change. `problem`: why the state cannot be computed, as { problem }. `heartbeat`:
 * nothing changed and the server is alive.
 */
/**
 * @typedef {object} StateFeed what the server keeps of one story while pages listen
 * @property {Set<SendEvent>} listeners
 * @property {{ hash: string, stateOrProblem: StateOrProblem, computedAtMs: number } | null} last
 *   what was last computed, with the hash that tells a change, and when
 * @property {Promise<StateOrProblem> | null} computing the computation under way
 * @property {NodeJS.Timeout[]} timers
 */

/**
 * @param {StateOrProblem} stateOrProblem
 * @returns {string} the same for two states that differ only by when they were computed
 */
const hashWithoutItsTime = (stateOrProblem) =>
  hashJsonValue(
    "state" in stateOrProblem
      ? { ...stateOrProblem.state, generatedAt: null }
      : stateOrProblem,
  )

/**
 * @param {SendEvent} send
 * @param {StateOrProblem} stateOrProblem
 */
const sendStateOrProblem = (send, stateOrProblem) =>
  "state" in stateOrProblem
    ? send("state", stateOrProblem.state)
    : send("problem", stateOrProblem)

/**
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.homeFolder the developer's home folder
 * @param {number} input.refreshMs how often the state of a story a page listens to is
 *   computed again
 * @param {number} input.heartbeatMs how often a listening page is told the server is alive
 * @param {number} input.reuseMs how long a state that was just computed answers the
 *   requests that ask for it, instead of a new computation each
 */
export function createStateFeeds({
  mainCheckout,
  homeFolder,
  refreshMs,
  heartbeatMs,
  reuseMs,
}) {
  /** @type {Map<string, StateFeed>} */
  const feedOfStory = new Map()

  /** @param {string} story */
  function findFeed(story) {
    const knownFeed = feedOfStory.get(story)
    if (knownFeed) return knownFeed
    /** @type {StateFeed} */
    const feed = {
      listeners: new Set(),
      last: null,
      computing: null,
      timers: [],
    }
    feedOfStory.set(story, feed)
    return feed
  }

  /**
   * Computes the state of a story now, unless a computation is under way, and tells
   * the listening pages when it changed.
   * @param {string} story
   * @returns {Promise<StateOrProblem>}
   */
  function refresh(story) {
    const feed = findFeed(story)
    feed.computing ??= computeStateOfStory(
      mainCheckout,
      homeFolder,
      story,
    ).then((stateOrProblem) => {
      feed.computing = null
      const hash = hashWithoutItsTime(stateOrProblem)
      if (hash !== feed.last?.hash)
        for (const send of feed.listeners)
          sendStateOrProblem(send, stateOrProblem)
      feed.last = { hash, stateOrProblem, computedAtMs: Date.now() }
      return stateOrProblem
    })
    return feed.computing
  }

  /**
   * What the state of a story reads was written (its inbox, the developer's
   * preferences): the pages listening to it are sent the state that holds what was
   * written, without waiting for the next refresh. A computation under way may have read
   * the files before the write: the new one starts once it ended.
   * @param {string} story
   * @returns {Promise<void>}
   */
  async function refreshAfterWrite(story) {
    const feed = findFeed(story)
    await feed.computing
    // Nobody listens: what was computed before the write is not reused.
    if (feed.listeners.size === 0) feed.last = null
    else await refresh(story)
  }

  return {
    /**
     * The state of a story for a request that asks for it: the one just computed when
     * there is one, so that requests in a row do not start a computation each.
     * @param {string} story
     * @returns {Promise<StateOrProblem>}
     */
    async readState(story) {
      const { last } = findFeed(story)
      return last && Date.now() - last.computedAtMs < reuseMs
        ? last.stateOrProblem
        : refresh(story)
    },
    /**
     * A page starts listening to a story: it receives the state at once, then each change.
     * @param {string} story
     * @param {SendEvent} send
     * @returns {() => void} what the page's leaving calls
     */
    subscribe(story, send) {
      const feed = findFeed(story)
      // Beside other pages, what they were last sent shows at once. For the first page
      // to listen, what was computed before it came may be old: it is forgotten, and
      // the refresh below sends the state as it is.
      if (feed.listeners.size === 0) feed.last = null
      else if (feed.last) sendStateOrProblem(send, feed.last.stateOrProblem)
      feed.listeners.add(send)
      if (feed.listeners.size === 1)
        feed.timers = [
          setInterval(() => refresh(story), refreshMs),
          setInterval(() => {
            for (const sendToPage of feed.listeners) sendToPage("heartbeat", {})
          }, heartbeatMs),
        ]
      refresh(story)
      return () => {
        feed.listeners.delete(send)
        // Nobody listens: Git and GitHub are left alone until a page comes back.
        if (feed.listeners.size === 0) feed.timers.forEach(clearInterval)
      }
    },
    refreshAfterWrite,
    /**
     * The developer's preferences were written: every story is sent its state again,
     * as after a write of its inbox.
     * @returns {Promise<void>}
     */
    async refreshEveryStoryAfterWrite() {
      await Promise.all([...feedOfStory.keys()].map(refreshAfterWrite))
    },
    /**
     * Stops every timer: the server is closing.
     * @returns {Promise<unknown>} settled once no computation is under way: until then
     *   a process still reads the repo and may write what GitHub answered
     */
    stop() {
      const feeds = [...feedOfStory.values()]
      for (const feed of feeds) feed.timers.forEach(clearInterval)
      return Promise.allSettled(feeds.map((feed) => feed.computing))
    },
  }
}
