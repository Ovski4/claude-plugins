// @ts-check
// The server asked for real, on this machine: who it answers to, and what each address
// gives.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { startServer } from "../scripts/server/server.mjs"
import { createRepoWithLaunchedLeaf } from "./support/launchedLeaf.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"
import { startServerOfRepo } from "./support/runningServer.mjs"
import { createTemporaryRepo } from "./support/temporaryRepo.mjs"

test("the server answers only to this machine, to reads, and to who carries its token", async (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext)
  const server = await startServerOfRepo(testContext, repo)
  /** @param {Parameters<typeof server.ask>} request */
  const askForStatusAndError = async (...request) => {
    const { status, body } = await server.ask(...request)
    return [status, JSON.parse(body).error]
  }
  const tokenRefused =
    "The token is missing or is not this server's: open the address pr-tree serve printed."
  assert.deepEqual(
    [
      await askForStatusAndError("/api/plans", { host: "evil.example" }),
      await askForStatusAndError("/api/plans", {
        host: `evil.example:${server.port}`,
      }),
      await askForStatusAndError("/api/plans", { method: "POST" }),
      await askForStatusAndError("/api/plans", { token: null }),
      await askForStatusAndError("/api/plans", { token: "x".repeat(32) }),
      await askForStatusAndError("/api/plans", { token: "short" }),
      // The page takes the token in its address, not in the header.
      await askForStatusAndError("/"),
      await askForStatusAndError("/?t=wrong"),
    ],
    [
      [403, "This server answers on this machine only."],
      [403, "This server answers on this machine only."],
      [405, "This server answers reads only."],
      [401, tokenRefused],
      [401, tokenRefused],
      [401, tokenRefused],
      [401, tokenRefused],
      [401, tokenRefused],
    ],
  )
  assert.equal(
    (await server.ask("/api/plans", { host: `localhost:${server.port}` }))
      .status,
    200,
  )
})

test("an address that names nothing the clone holds finds nothing, whatever it is made of", async (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext)
  const server = await startServerOfRepo(testContext, repo)
  const addresses = [
    "/elsewhere",
    "/api",
    "/api/secrets",
    "/api/settings/more",
    "/api/plans/NC-9999/state",
    "/api/plans/NC-1499",
    "/api/plans/NC-1499/toString",
    "/api/plans/NC-1499/state/more",
    "/api/plans/NC-1499/plan/more",
    "/api/plans/NC-1499/events/more",
    "/api/plans/NC-9999/events",
    // A leaf id or a file name that climbs out of the plan folder.
    "/api/plans/NC-1499/briefs/..",
    "/api/plans/NC-1499/briefs/%2E%2E%2Fplan.json",
    "/api/plans/NC-1499/briefs/4.2/more",
    "/api/plans/NC-1499/briefs/9.9",
    "/api/plans/NC-1499/captures/4.2",
    "/api/plans/NC-1499/captures/4.2/..%2F..%2Fplan.json",
    "/api/plans/NC-1499/captures/9.9/week.png",
    "/api/plans/%E0%A4%A/state",
    "/api/plans/..%2F..%2Fsettings.json/state",
  ]
  for (const address of addresses)
    assert.deepEqual(
      [address, (await server.ask(address)).status],
      [address, 404],
    )
})

test("the page of a story is served with what it draws; a plan that is not rendered says what to run", async (testContext) => {
  const { repo, runPlan } = createRepoWithFilledPlan(testContext)
  const server = await startServerOfRepo(testContext, repo)
  const pageAddress = `/?t=${server.token}`
  assert.deepEqual(await server.ask(pageAddress, { token: null }), {
    status: 409,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify({
      error:
        "plan.json was never rendered: run pr-tree plan render NC-1499 first, so that the page shows the plan as it is.",
    }),
  })
  assert.equal((await server.ask("/api/plans/NC-1499/plan")).status, 409)

  runPlan("render", "NC-1499")
  const page = await server.ask(pageAddress, { token: null })
  assert.deepEqual(
    [page.status, page.contentType],
    [200, "text/html; charset=utf-8"],
  )
  assert.match(page.body, /^<!doctype html>/i)
  assert.match(page.body, /"story":\{"key":"NC-1499"/)
  // The page carries the server's token, and receives the state once it listens.
  assert.ok(
    page.body.includes(
      `"follow":{"state":null,"token":"${server.token}","plansIndexHref":null`,
    ),
  )
  assert.equal(
    (await server.ask(`${pageAddress}&story=NC-1499`, { token: null })).body,
    page.body,
  )
  assert.deepEqual(
    JSON.parse(
      (await server.ask(`${pageAddress}&story=NC-9999`, { token: null })).body,
    ),
    { error: 'No plan for the story "NC-9999".' },
  )

  // What the page draws of the plan, a leaf's brief, and the plans of the clone.
  const pageData = await server.askJson("/api/plans/NC-1499/plan")
  assert.deepEqual(
    [
      pageData.story.key,
      pageData.leaves.map((/** @type {{ id: string }} */ leaf) => leaf.id),
    ],
    ["NC-1499", ["4.1", "4.2"]],
  )
  const brief = await server.ask("/api/plans/NC-1499/briefs/4.2")
  assert.deepEqual(
    [brief.status, brief.contentType, brief.body],
    [200, "text/plain; charset=utf-8", pageData.leaves[1].brief],
  )
  fs.mkdirSync(path.join(repo.root, ".pr-tree/local/plans/NC-0001"))
  const plans = await server.askJson("/api/plans")
  assert.match(plans[1].changedAt, /^\d{4}-\d\d-\d\dT/)
  assert.deepEqual(
    plans.map((/** @type {object} */ plan) => ({
      ...plan,
      changedAt: undefined,
    })),
    [
      { story: "NC-0001", isUsable: false, changedAt: undefined },
      {
        story: "NC-1499",
        title: "FLOW regulation editor: planning mode",
        isUsable: true,
        approval: "never-approved",
        leafCount: 2,
        changedAt: undefined,
      },
    ],
  )

  // With several plans, the home address lists them, and a story's page links back.
  const index = await server.ask(pageAddress, { token: null })
  assert.deepEqual(
    [index.status, index.contentType],
    [200, "text/html; charset=utf-8"],
  )
  assert.deepEqual(
    [...index.body.matchAll(/<tr><td>(.*?)<\/tr>/g)].map(([, row]) =>
      row.replaceAll(/\d{4}-\d\d-\d\d/g, "<day>"),
    ),
    [
      `<a href="/?t=${server.token}&amp;story=NC-0001">NC-0001</a></td><td colspan="3">plan.json cannot be read</td>`,
      `<a href="/?t=${server.token}&amp;story=NC-1499">NC-1499</a> — FLOW regulation editor: planning mode</td><td>Draft</td><td>2</td><td><day></td>`,
    ],
  )
  assert.ok(
    (
      await server.ask(`${pageAddress}&story=NC-1499`, { token: null })
    ).body.includes(
      `"token":"${server.token}","plansIndexHref":"/?t=${server.token}"`,
    ),
  )

  // A settings file that is refused: the server says why, and goes on answering.
  const { settings, preferences } = await server.askJson("/api/settings")
  assert.deepEqual(
    [settings.mainBranch, settings.server, preferences.lineTarget],
    ["main", { port: 4777 }, 300],
  )
  repo.write(".pr-tree/settings.json", { langage: "fr" })
  const refused = await server.ask("/api/settings")
  assert.equal(refused.status, 409)
  assert.match(JSON.parse(refused.body).error, /"langage" is not a known field/)
})

test("a clone without a plan has no page yet", async (testContext) => {
  const repo = createTemporaryRepo(testContext)
  repo.write(".pr-tree/settings.json", {})
  const server = await startServerOfRepo(testContext, repo)
  const withoutPlan = await server.ask(`/?t=${server.token}`, { token: null })
  assert.deepEqual(
    [withoutPlan.status, JSON.parse(withoutPlan.body)],
    [
      404,
      {
        error:
          "This clone has no plan yet: start one with pr-tree plan init <story>.",
      },
    ],
  )
  assert.deepEqual(await server.askJson("/api/plans"), [])
})

test("a registered capture is served as its image, and the state of a story as status --json gives it", async (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext)
  repo.write(
    path.join(path.dirname(repo.root), "captures/week.png"),
    "an image",
  )
  repo.runPrTree(worktree, "capture", "before", "../captures")
  const server = await startServerOfRepo(testContext, repo, { reuseMs: 60_000 })
  assert.deepEqual(
    await server.ask("/api/plans/NC-1499/captures/4.2/week.png"),
    {
      status: 200,
      contentType: "image/png",
      body: "an image",
    },
  )
  assert.equal(
    (await server.ask("/api/plans/NC-1499/captures/4.2/day.png")).status,
    404,
  )
  assert.equal(
    (await server.ask("/api/plans/NC-1499/captures/4.1/week.png")).status,
    404,
  )

  const state = await server.askJson("/api/plans/NC-1499/state")
  assert.deepEqual(
    [state.story.key, state.groups[0].branch, state.counts],
    [
      "NC-1499",
      "feature/NC-1520",
      { leaves: 2, merged: 0, cancelled: 0, running: 1, yours: 0 },
    ],
  )
  // A file registered by hand whose name is no image's is never served as a page.
  const capturesFolder =
    ".pr-tree/local/plans/NC-1499/leaves/4.2/captures/before"
  repo.write(`${capturesFolder}/notes.html`, "<p>notes</p>")
  repo.write(`${capturesFolder}/captures.json`, {
    takenAt: "2026-11-26T09:13:00.000Z",
    head: "34ee98aa6",
    captures: [{ file: "notes.html", sha256: "0f3a" }],
  })
  assert.equal(
    (await server.ask("/api/plans/NC-1499/captures/4.2/notes.html"))
      .contentType,
    "application/octet-stream",
  )

  // A file of the plan folder that is not what the code wrote: a mistake the server
  // answers without its details, which stay in its terminal.
  repo.write(
    ".pr-tree/local/plans/NC-1499/leaves/4.2/captures/before/captures.json",
    "{",
  )
  const errorOutput = testContext.mock.method(console, "error", () => {})
  const failed = await server.ask("/api/plans/NC-1499/captures/4.2/week.png")
  assert.deepEqual(
    [failed.status, JSON.parse(failed.body)],
    [500, { error: "The server failed: see its terminal." }],
  )
  assert.equal(errorOutput.mock.callCount(), 1)

  // A state that was just computed answers the requests that follow; past that time,
  // it is computed again.
  repo.write(".pr-tree/local/plans/NC-1499/plan.json", "{")
  assert.equal((await server.ask("/api/plans/NC-1499/state")).status, 200)
  const serverWithoutReuse = await startServerOfRepo(testContext, repo, {
    reuseMs: 0,
  })
  const refused = await serverWithoutReuse.ask("/api/plans/NC-1499/state")
  assert.equal(refused.status, 409)
  assert.match(JSON.parse(refused.body).error, /plan\.json/)
})

test("a taken port makes the server try the next one, or fail when that port was asked for", async (testContext) => {
  const repo = createTemporaryRepo(testContext)
  const first = await startServerOfRepo(testContext, repo)
  const second = await startServerOfRepo(testContext, repo, {
    port: first.port,
    canTryNextPorts: true,
  })
  assert.ok(second.port > first.port)
  assert.notEqual(second.token, first.token)
  await assert.rejects(
    startServer({
      mainCheckout: repo.root,
      homeFolder: repo.homeFolder,
      port: first.port,
      canTryNextPorts: false,
    }),
    /EADDRINUSE/,
  )
})

test("the page writes to the inbox of a story, and nowhere else: JSON, of the right shape, that the plan does not contradict", async (testContext) => {
  const { repo, runPlan, planFolder } = createRepoWithFilledPlan(testContext)
  runPlan("render", "NC-1499")
  // Each request that needs the state has it computed: none is reused.
  const server = await startServerOfRepo(testContext, repo, { reuseMs: 0 })
  const inbox = "/api/plans/NC-1499/inbox"
  /**
   * @param {unknown} given
   * @param {Parameters<typeof server.ask>[1]} [request]
   */
  const send = async (given, request) => {
    const { status, body } = await server.ask(inbox, {
      method: "POST",
      sent: typeof given === "string" ? given : JSON.stringify(given),
      ...request,
    })
    return [status, JSON.parse(body)]
  }
  const correction = {
    type: "plan-correction",
    leaf: "4.2",
    words: "Split it.",
  }
  const readsOnly = { error: "This server answers reads only." }
  assert.deepEqual(
    [
      await send(correction, { token: null }),
      await send(correction, { contentType: "text/plain" }),
      await send("{ not json"),
      await send(JSON.stringify("x".repeat(70_000))),
      await send([]),
      await send(Array.from({ length: 21 }, () => correction)),
      await send(correction, { method: "GET", sent: undefined }),
      await send(correction, { method: "PUT" }),
      await send(null),
      [
        (
          await server.ask("/api/plans/NC-1499/plan", {
            method: "POST",
            sent: "{}",
          })
        ).status,
        readsOnly,
      ],
      await send({ ...correction, leaf: "9.9" }),
      await send([correction, { type: "plan-setting", setting: "tool" }]),
      // Not approved: no leaf can be picked. The state is read for it.
      await send({ type: "wave-picked", leaves: ["4.1"] }),
      await send([correction, { type: "wave-picked", leaves: ["4.1"] }]),
    ],
    [
      [
        401,
        {
          error:
            "The token is missing or is not this server's: open the address pr-tree serve printed.",
        },
      ],
      [415, { error: "What is sent must be JSON, and say so." }],
      [400, { error: "What is sent is not JSON." }],
      [413, { error: "What is sent is too large." }],
      [400, { error: "A request holds 1 to 20 items, this one holds 0." }],
      [400, { error: "A request holds 1 to 20 items, this one holds 21." }],
      [405, { error: "This address is written to, not read." }],
      [405, readsOnly],
      [
        409,
        {
          error:
            'The item is refused:\n- "type" must be one of plan-correction, plan-setting, plan-answer, plan-approved, answer, wave-picked, changes-requested',
        },
      ],
      [405, readsOnly],
      [409, { error: 'The item is refused:\n- the plan has no leaf "9.9"' }],
      [
        409,
        {
          error:
            'The items are refused, and none was kept:\n- item 2: "value" is missing',
        },
      ],
      [
        409,
        {
          error:
            'The item is refused:\n- the leaf 4.1 cannot be launched now: its status is "planned"',
        },
      ],
      [
        409,
        {
          error:
            'The items are refused, and none was kept:\n- item 2: the leaf 4.1 cannot be launched now: its status is "planned"',
        },
      ],
    ],
  )
  assert.equal(fs.existsSync(path.join(planFolder, "inbox")), false)

  const [status, { ids }] = await send([
    correction,
    { type: "plan-setting", setting: "lineTarget", value: 250 },
  ])
  assert.equal(status, 201)
  // The items of one request keep the order they were given in.
  assert.deepEqual(
    ids.map((/** @type {string} */ id) => id.split("-").slice(1, 3).join("-")),
    ["00-plan", "01-plan"],
  )
  assert.deepEqual([...ids].sort(), ids)
  assert.deepEqual(
    ids.map((/** @type {string} */ id) => {
      const { at, ...item } = JSON.parse(
        fs.readFileSync(path.join(planFolder, "inbox", `${id}.json`), "utf8"),
      )
      return item
    }),
    [
      { id: ids[0], via: "page", ...correction },
      {
        id: ids[1],
        via: "page",
        type: "plan-setting",
        setting: "lineTarget",
        value: 250,
      },
    ],
  )

  // Two answers to one question, sent together, are refused: only one could count.
  repo.write(path.join(planFolder, "questions.json"), [
    buildQuestion("4.2/1", "open"),
  ])
  const answer = { type: "answer", question: "4.2/1" }
  assert.deepEqual(
    await send([
      { ...answer, option: 0 },
      { ...answer, option: 1 },
    ]),
    [
      409,
      {
        error:
          "The items are refused, and none was kept:\n- item 1: the question 4.2/1 is answered twice in what was sent\n- item 2: the question 4.2/1 is answered twice in what was sent",
      },
    ],
  )
  // One answer is kept in the question at once, with the item that carries it.
  const [answerStatus, answered] = await send({ ...answer, option: 1 })
  assert.equal(answerStatus, 201)
  const [question] = JSON.parse(
    fs.readFileSync(path.join(planFolder, "questions.json"), "utf8"),
  )
  assert.deepEqual(
    [question.status, question.answer.option, question.answer.via],
    ["answered", 1, "page"],
  )
  assert.equal(question.answer.inboxItem, answered.ids[0])

  // A state that cannot be computed is said, and nothing is kept.
  repo.write(path.join(planFolder, "launches.jsonl"), "not a launch\n")
  const [statusWithoutState, { error }] = await send({
    type: "wave-picked",
    leaves: ["4.1"],
  })
  assert.equal(statusWithoutState, 409)
  assert.match(error, /launches\.jsonl is refused/)
})

test("the page sets the number of agents at a time in the clone's preferences, and the states computed from then on count it", async (testContext) => {
  const { repo, runPlan } = createRepoWithFilledPlan(testContext)
  runPlan("render", "NC-1499")
  const server = await startServerOfRepo(testContext, repo, { reuseMs: 0 })
  /**
   * @param {unknown} given
   * @param {Parameters<typeof server.ask>[1]} [request]
   */
  const send = async (given, request) => {
    const { status, body } = await server.ask(
      "/api/preferences/agents-at-a-time",
      { method: "POST", sent: JSON.stringify(given), ...request },
    )
    return [status, JSON.parse(body)]
  }
  const refused = [
    409,
    {
      error:
        "The number of agents at a time must be a whole number, 1 or more.",
    },
  ]
  assert.deepEqual(
    [
      await send({ agentsAtATime: 4 }, { token: null }),
      await send({ agentsAtATime: 4 }, { method: "GET", sent: undefined }),
      await send({ agentsAtATime: 0 }),
      await send({ agentsAtATime: 2.5 }),
      await send(4),
    ],
    [
      [
        401,
        {
          error:
            "The token is missing or is not this server's: open the address pr-tree serve printed.",
        },
      ],
      [405, { error: "This address is written to, not read." }],
      refused,
      refused,
      refused,
    ],
  )
  assert.equal(
    (await server.askJson("/api/plans/NC-1499/state")).slots.total,
    2,
  )
  assert.deepEqual(await send({ agentsAtATime: 4 }), [
    200,
    { agentsAtATime: 4 },
  ])
  assert.deepEqual(
    JSON.parse(
      fs.readFileSync(
        path.join(repo.root, ".pr-tree/local/preferences.json"),
        "utf8",
      ),
    ),
    { agentsAtATime: 4 },
  )
  assert.equal(
    (await server.askJson("/api/plans/NC-1499/state")).slots.total,
    4,
  )
})
