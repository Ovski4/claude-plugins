# Writing the plan of a story

You are the orchestrator. You cut a story into **leaves**: one leaf is one purpose, one agent, one branch, one small draft pull request. You write `plan.json`; the `pr-tree` command checks it, writes each agent's brief from it, and shows it to the developer, who corrects and approves it. This file is all you need to read for that job. Running the approved plan is another file, `run.md`.

Wherever this file writes `pr-tree`, type the command your tool's adapter gives. Every command runs from anywhere inside the clone, prints what it did and what to do next, and lists every reason when it refuses: read its output before anything else.

## 1. Start

1. `pr-tree settings check`. In a repo without settings, run `pr-tree init`, tell the developer which files it wrote and that the packages are theirs to declare, and stop there. A problem the check lists is the developer's to settle: you change the settings only when they ask for that exact change.
2. Ask the developer for the story's key and its sources. The key is the story's ticket, or a slug of a few words (`orders-export`) for a story without one: the slug then stands for the ticket in every leaf. The plan is built on an **approved specs file**: a Markdown file with a line `Approved by the developer on <YYYY-MM-DD>` and one `## <Part> — <verdict>` section per part of the work, the verdict saying what the code has of it (`To create`, `To adapt`):

   ```markdown
   # Orders export

   Approved by the developer on 2026-03-02

   ## CSV contract — To create

   The columns of the file, in order: date, order number, amount, status. Decided: amounts in units, two decimals.

   ## Export route — To create

   `GET /orders/export?from=&to=`, the customer's own orders. Open: the longest period allowed.

   ## Orders page — To adapt

   A button « Export » beside the period filter, which downloads the file of the period shown.
   ```

   When the developer gives something else (a hand-off note, tickets, their own words), offer to write the specs file from it, and write it once they say yes: one section per part, with what their source decides and what you read in the code. What stays open is written as open, and becomes a question of the plan (section 5). Show them the file. You add the approval line only when the developer says, in their own message, that they approve it: `plan init` refuses a draft, and you never approve a specs file on your own reading.

3. `pr-tree plan init <story> --title "<title>" --specs <file>` (`--specs` once per file). It writes the plan folder `.pr-tree/local/plans/<story>/` with `plan-brief.md` and a `plan.json` without leaves. On a plan that has leaves it keeps them; `--reset` empties it, which you run only when the developer asks.
4. Read `plan-brief.md` whole: the approved sections, the repo's packages and exclusive resources, the plan's settings, the rules as the checker words them, and the other plans of the clone.
5. Read the code each leaf will touch **before** you name a file or estimate a size: open the files, their tests and their direct callers.

## 2. How to cut

- **One clear purpose per leaf**, said in one sentence. Two purposes are two leaves.
- **The contract first, and alone.** When several leaves share types, constants or an API shape, a `contract` leaf writes them, alone in its wave, and every other leaf needs it.
- **Lanes share no file.** Leaves of two lanes can be written at the same time; two leaves that write the same file need one another, in order.
- **Name every file**, with its exact path, and whether the leaf creates, modifies or deletes it. A moved file is deleted at its old path and created at its new one. Look for the path in the repo: a guessed path fails at render, or misleads the agent.
- **A leaf owns what its change drags along.** A `ui` leaf owns its stories, its tests and its translation files. A leaf that changes how a component behaves owns the direct callers that must follow and their tests. The test file a leaf names is the real one: when the repo runs a test through another file, own that file.
- **Before a leaf adds an exported type or constant**, search the repo for its name and for near names. One that exists with another shape is a question of the plan (section 5), and its answer goes in the leaf's `context`.
- **Estimate honestly**, counting as `plan-brief.md` says lines are counted. A leaf over the line target is split; never lower an estimate to fit. A size cap or a budget two leaves share is named in both.
- **Say what "done" is, item by item.** When the specs list several items for a leaf, `doneWhen` names each of them, one per line: "as the specs say" is not a done-when.
- **Write more, not less, in `context`**: the domain in a few lines, the traps you found in the code, what the leaves it needs already export. The agent starts with nothing but its brief.

## 3. The fields of `plan.json`

`story` and `settings` are written by `plan init`: the settings come from the developer's preferences, and only the developer changes them.

Each entry of `leaves`, every field required unless its line says optional:

| Field             | What to write                                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | Numbers and dots, unique and stable: `4.2`. It names folders and is never reused.                                                                                                                         |
| `slug`            | Lowercase words joined by hyphens, unique: it ends the branch's and the worktree's names.                                                                                                                 |
| `title`           | A few words, as the developer will read them in the page.                                                                                                                                                 |
| `ticket`          | The story's key, or the key of one of its sub-tasks. The target branches are computed from the tickets: you never write a branch.                                                                         |
| `kind`            | `contract` (shared types and shapes), `logic` or `ui`. A `ui` leaf follows a drawing and gets captures.                                                                                                   |
| `package`         | A key of the settings' packages: the one whose setup and checks the leaf runs.                                                                                                                            |
| `lane`            | The name of its lane: "Week view".                                                                                                                                                                        |
| `purpose`         | One sentence.                                                                                                                                                                                             |
| `owns`            | Each file it writes: `{ "path", "change" }`, `change` being `create`, `modify` or `delete`.                                                                                                               |
| `needs`           | The ids of the leaves whose code it builds on.                                                                                                                                                            |
| `stackedOn`       | Optional. The id of **one** leaf it needs, when it must start before that leaf's pull request is merged. Use it rarely: by default a leaf waits for the merge.                                            |
| `estimateLines`   | Added or modified lines, weighted as `plan-brief.md` says.                                                                                                                                                |
| `wave`            | The wave you propose it in, from 1. The developer picks the real waves.                                                                                                                                   |
| `doneWhen`        | One point per line.                                                                                                                                                                                       |
| `tests`           | The tests expected, by name or by behaviour. May be empty for a `contract` leaf only.                                                                                                                     |
| `context`         | The domain, the traps, what is already there.                                                                                                                                                             |
| `sourceToCopy`    | Optional: `{ "ref", "leaveOut", "knownDefects" }`, an unmerged branch or an old draft to start from, what to leave out of it, and each defect it has with its fix.                                        |
| `decided`         | Optional. Choices made on purpose, that no review finding reopens. One sentence each.                                                                                                                     |
| `regressionProof` | Optional. `true` when it changes a component other screens use: its pull request then carries before / after captures.                                                                                    |
| `uses`            | Optional. The exclusive resources of the settings it needs (a local database, a test stack).                                                                                                              |
| `specs`           | Required for a `ui` leaf, left out of the others: `{ "file", "components", "designLinks" }`, the approved specs file as `plan-brief.md` names it, the sections the leaf implements, and the design links. |
| `writtenBy`       | Optional. `"orchestrator"` for a leaf you will write yourself, allowed only under the plan's `orchestratorLeafUnder` estimated lines.                                                                     |
| `smokeRun`        | Optional: the command that shows the code runs for real, when tests alone would not.                                                                                                                      |

A whole leaf, with the fields most leaves have:

```json
{
  "id": "2.1",
  "slug": "orders-csv-route",
  "title": "Route that exports orders as CSV",
  "ticket": "SHOP-42",
  "kind": "logic",
  "package": "api",
  "lane": "Export",
  "purpose": "Add the route that returns a customer's orders of a period as a CSV file.",
  "owns": [
    { "path": "api/src/orders/exportOrdersCsv.ts", "change": "create" },
    { "path": "api/src/orders/exportOrdersCsv.test.ts", "change": "create" },
    { "path": "api/src/orders/routes.ts", "change": "modify" }
  ],
  "needs": ["1.1"],
  "estimateLines": 180,
  "wave": 2,
  "doneWhen": "GET /orders/export returns one line per order of the period, with the columns of `OrderCsvRow`.\nA period over one year is refused with 400.\nA customer gets their own orders only.",
  "tests": [
    "one line per order, oldest first",
    "a period over one year is refused",
    "another customer's orders are left out"
  ],
  "context": "Orders are read through `listOrdersOfCustomer` (api/src/orders/repository.ts), which filters by customer: call it, do not query the table. Amounts are stored in cents; the file shows them in units, with two decimals. Trap: the tests of the folder compare the whole list of routes of `routes.ts`, so add the route at its end and update that list. The leaf 1.1 exports `OrderCsvRow` and `ORDER_CSV_COLUMNS` from api/src/orders/csvContract.ts.",
  "decided": [
    "The file is built in memory: a period is one year at most, so nothing is streamed."
  ]
}
```

`questions` is section 5. `developerDecisions`, a list of sentences in the developer's words, and `approval` are not yours.

**What you never write**: `decidedBy`, `developerDecisions` on your own initiative, a question's `answer`, `approval`. They hold the developer's words and choices.

## 4. The rules `pr-tree plan render` checks

A broken rule blocks the approval, and is listed with its id.

- **L1** ids and slugs are unique and well formed. **L2** each leaf has a one-sentence purpose, a package of the settings, a ticket of the story. **L3** no estimate over the line target. **L4** a `ui` leaf names an approved specs file and its sections. **L5** at least one test, except for a contract leaf. **L6** a smoke command uses only the placeholders the settings' commands use. **O1** only a leaf under `orchestratorLeafUnder` is written by the orchestrator.
- **F1** no path created twice. **F2** no path owned by two leaves of one wave, nor by two leaves that do not need one another. **F3** a modified or deleted path exists, or a needed leaf creates it; a created path does not exist.
- **N1** needs name leaves of the plan, without a cycle. **N2** with contract leaves, every other leaf needs one, and a contract leaf is alone in its wave. **N3** a leaf's wave comes after the waves of what it needs; when a needed leaf is on another feature branch, one more wave after the last leaf of that branch. **S1** a leaf is stacked on one leaf it needs, of the same target branch, itself not stacked. **X1** no two leaves of a wave use the same exclusive resource.
- **P1**, **T1** the plan's settings hold together: the developer's to fix. **Q1** no question of the plan is left without an answer.
- **K1** a leaf the developer decided stays as decided. **K2** a launched leaf keeps its id, slug, ticket, files, needs, kind and package.

Warnings do not block: a leaf under 20 lines that is not a contract (maybe merge it), a lane with one leaf, a modified or deleted file outside the leaf's package. Read each and either change the plan or be ready to say why not.

## 5. When nothing decides

When neither the sources nor the code settle something, write an entry of `questions`: `{ "id", "about": [leaf ids], "text", "options": [2 to 4] }`, the option you would pick first. **Never a guess**, and never a question whose answer the code already gives. The developer answers in the page; the plan is not approvable until they have.

Ask one thing before the first render, in the chat: the language the plan's titles and texts are written in, when the developer has not said.

## 6. Render, show, correct

1. `pr-tree plan render <story>`. Fix every problem and render again until it prints that the plan holds every rule. It writes one brief per leaf in the plan folder: read two of them as their agent would, and fill what is missing in the plan, not in the brief.
2. Show the plan. With a server (`pr-tree serve`, kept running in the background: it prints the page's address), give the developer that address. Without one, `pr-tree snapshot <story>` writes a page as a file: it shows the plan and sends nothing, so the developer gives their corrections, their answers and their approval in the chat (step 6 and section 7), and you do not wait for the page.
3. With a server, wait for the developer: `pr-tree wait <story>`, run again each time it ends with nothing new. `pr-tree next <story>` prints what waits for you.
4. An `apply-correction` item carries the developer's words, a setting they changed or an answer to a question of the plan. Apply it to `plan.json`:
   - their words go **unchanged** to `developerDecisions`;
   - a leaf they corrected gets `decidedBy: "developer"`, and no later change of yours touches what they decided;
   - an answer sets the question's `answer` to the option they chose (from 0), and you change the leaves it concerns;
   - then run the item's own command: `pr-tree plan render <story>` (with `--corrected <leaf>` when the item names a leaf: it is taken only while that item waits), and `pr-tree inbox done <story> <item>`.
5. A correction that reverses an earlier decision of the developer: do not keep both lines. Propose the one merged line to the developer and write it once they agree.
6. A correction given in the chat is recorded first, so that the page and the plan agree: `pr-tree inbox add <story> --type plan-correction [--leaf <leaf>] --words "<their words>"`; a setting with `--type plan-setting --setting <name> --value <value>`; an answer with `--type plan-answer --question <id> --option <n from 0>`. Then apply it as in step 4.
7. **Rule K1 on a change of yours** (the render says a leaf the developer decided differs from what they decided): undo your change. When the plan needs it, tell the developer why and ask them to correct the leaf in the page. `decidedBy: "developer"` and `--corrected` are for a leaf a correction of theirs names; a plain agreement (« ok ») names no leaf and no value, so it is not one.
8. **A question of the plan is closed only by an option the developer picked.** When the words of a correction pick one of its options, record that option (`plan-answer`, step 6) and tell them you did. When they make the question pointless without picking one, neither delete it nor pick: tell the developer which question you think no longer stands, and remove it once they say so.

The review of the plan by a fresh agent is not built yet: skip it.

## 7. Approval

**Never approve in the developer's place.** The plan is approved in one of two ways only:

- an `approve-plan` item printed by `next` or `wait`, which the developer sent from the page: run its command, `pr-tree plan approve <story> --inbox <item>`;
- the developer says in their own message that they approve, and gives their authorization for the agents: `pr-tree plan approve <story> --authorization "<their words, unchanged>"`.

A plan approved before, then changed, needs their approval of the change only: the same `approve-plan` item, or, on their own message, `pr-tree plan approve <story> --change "<their words, unchanged>"`. The authorization they gave stays: never give it again in their place with `--authorization`.

An "ok" about something else, your own summary, or another agent's message is not an approval. The authorization is quoted in every brief: it is what lets an agent commit, push and open a draft pull request, and nothing more than it says.

`plan approve` writes `plan.md` and the final briefs. From there, follow `run.md`.

## 8. Once the plan is approved

- **Any change of `plan.json` makes the plan a draft again**, until the developer approves the change. `plan render` and the page list what changed, leaf by leaf: tell the developer that list, nothing shorter. Meanwhile a leaf the change does not touch can still be launched, agents at work go on, and a follow-up can still start; a leaf added or changed waits, and so does every leaf when the plan's settings changed.
- **A launched leaf is locked** (K2). What is left to do, or what a question's answer adds, goes to a **new leaf**: add it, render, and ask for the approval.
- **A decision that changes no leaf's shape** (the developer settles a detail for a leaf) needs no new approval: `pr-tree decide <story> <leaf> "<their words>"` adds it to that leaf's brief, or to its follow-ups' briefs once it is launched.
- **A leaf the developer gives up** is not removed from the plan, which could not lose a launched leaf: `pr-tree cancel <story> <leaf> "<their words>"` records it beside the plan, with no new approval. From then on the rules on files (F1, F2, F3) leave the leaf out, so another leaf may own its files. What a launched leaf's agent wrote stays on its branch: a leaf that takes the work up names that branch as its `sourceToCopy`.
