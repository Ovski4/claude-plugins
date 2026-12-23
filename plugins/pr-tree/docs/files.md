# Files

Part of the reference of [pr-tree](../README.md).

Under `.pr-tree/local/plans/<story>/` of the main checkout:

| File                                 | Written by                                                              | Content                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `sources/specs/<name>.md`            | `plan init`                                                             | the approved specs the plan is built on, copied                                                                           |
| `plan-brief.md`                      | `plan init`                                                             | what the orchestrator reads before it fills the plan                                                                      |
| `plan.json`                          | `plan init`, then the orchestrator; `plan approve` stamps it            | the plan (type `Plan` of `scripts/lib/plan.mjs`)                                                                          |
| `render.json`                        | `plan render`                                                           | the broken rules and warnings of the last render, the plan's hash, the leaves the developer decided                       |
| `briefs/<leaf>.md`                   | `plan init`, `plan render`, `plan approve`                              | the brief an agent receives for the leaf                                                                                  |
| `brief-hashes.json`                  | `plan init`, `plan render`, `plan approve`                              | the hash of each brief as written: what tells a brief edited by hand since                                                |
| `snapshot.html`                      | `snapshot`                                                              | the page of the plan, in one file                                                                                         |
| `plan.md`                            | `plan approve`                                                          | the approved plan as a text to read                                                                                       |
| `plan-approved.json`                 | `plan approve`                                                          | the plan as it was approved: what a launched leaf promised                                                                |
| `github.json`                        | `status`, `snapshot`, `report`, the server                              | what GitHub last said of the plan's pull requests, and when: reused during `github.pollSeconds`                           |
| `github-review-threads.json`         | the state's readers: `status`, `next`, `wait`, the server               | the review threads of the leaves' open pull requests, and when: reused during `github.reviewCommentPollSeconds`           |
| `review-comments.json`               | the state's readers, `review-comment done`                              | when the plan's review threads were first read, and the developer's comments the orchestrator marked handled              |
| `queue-shown.json`                   | `next`, `wait`                                                          | the items of the orchestrator's queue last printed: `wait` ends on an item that is not among them                         |
| `inbox/<time>-<type>-<random>.json`  | the server (from the page), `inbox add`                                 | one decision of the developer, until the orchestrator acted on it (type `InboxItem` of `scripts/lib/inbox.mjs`)           |
| `leaves/<leaf>/check.json`           | `check --file`                                                          | the orchestrator's check of a reported leaf (type `Check` of `scripts/lib/orchestratorCheck.mjs`)                         |
| `questions.json`                     | `report`, the inbox (an answer), `question apply`                       | the questions the leaves' agents asked, each open, answered or applied (type `Question` of `scripts/lib/questions.mjs`)   |
| `launches.jsonl`                     | `launch`                                                                | one line per launch (type `Launch` of `scripts/lib/launches.mjs`); never rewritten                                        |
| `launch-notes.jsonl`                 | `launch --end`, `--agent`, `--usage`, `--replace-agent`; `check --file` | what is learnt of a launch afterwards: its end, its agent, its cost                                                       |
| `cancelled-leaves.jsonl`             | `cancel`                                                                | one line per leaf the developer gave up, with their reason (type `LeafCancellation` of `scripts/lib/cancelledLeaves.mjs`) |
| `leaves/<leaf>/follow-up-<n>.md`     | `launch --follow-up`                                                    | the brief of a follow-up                                                                                                  |
| `leaves/<leaf>/replacement-<n>.md`   | `launch --replace-agent`                                                | the brief of an agent that replaces one stopped before it finished                                                        |
| `leaves/<leaf>/runs.jsonl`           | `run`, `step`                                                           | one line per command run or start marker                                                                                  |
| `leaves/<leaf>/captures/before/`     | `capture before`                                                        | the images, and `captures.json` with their hash and commit                                                                |
| `leaves/<leaf>/captures/questions/`  | `capture question`                                                      | the images the agent shows with its questions                                                                             |
| `leaves/<leaf>/findings-<step>.json` | `findings`, from the agent's file                                       | the accepted findings (type `FindingsFile`)                                                                               |
| `leaves/<leaf>/report.json`          | `report`, from the agent's file                                         | the accepted report (type `Report`)                                                                                       |
| `leaves/<leaf>/moved-lines.json`     | `lines --moved`                                                         | the lines the agent declared as only moved (attested)                                                                     |
| `leaves/<leaf>/size-acceptance.json` | `lines --accepted`                                                      | the developer's acceptance of a size over the limit: the size, their words, when (attested)                               |

`.pr-tree/local/server.json` names the server of the clone (port, process, token); only
its owner can read it. It stays when the server stops, so that the next start takes the
same token: deleting it, or `serve --new-token`, changes the page's address.

A launch line carries `base`, the ref the leaf's branch was created from: the leaf's diff
and its size are measured from the merge base of the branch and that ref.
