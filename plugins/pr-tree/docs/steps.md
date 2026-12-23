# The steps

Part of the reference of [pr-tree](../README.md).

| #   | Id                   | Proof             | When it is done                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | -------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `setup`              | command, observed | every command of the last run ended with 0, skipped ones aside                                                                                                                                                                                                                                                                                                                                        |
| 2   | `captures-before`    | file, observed    | `ui` leaves: at least one capture registered                                                                                                                                                                                                                                                                                                                                                          |
| 3   | `code`               | git, observed     | a commit, a size not over the limit, and checks run on one of the leaf's commits; failed over the limit                                                                                                                                                                                                                                                                                               |
| 4   | `checks`             | command, observed | the last run passed **on the branch's last commit**; a later commit makes it wait again, and so does a run whose every command was skipped                                                                                                                                                                                                                                                            |
| 5   | `smoke`              | command, observed | leaves whose plan gives a smoke command (`smokeRun`): its last run passed on the branch's last commit                                                                                                                                                                                                                                                                                                 |
| 6–7 | `simplify`, `review` | file, attested    | a findings file is accepted; fails if a kept finding's commit leaves the branch                                                                                                                                                                                                                                                                                                                       |
| 8   | `pr`                 | GitHub, observed  | the leaf's branch has a pull request, opened as a draft, reviewed by its own author (a review, or a comment holding `github.selfReviewMarker`; unless `steps.pr.selfReview` is `off`), into the branch computed for the leaf, or into the branch of the leaf it is stacked on                                                                                                                         |
| 9   | `captures-pr`        | GitHub, observed  | `ui` leaves: the PR's description holds at least one image                                                                                                                                                                                                                                                                                                                                            |
| 10  | `report`             | file, attested    | a report is accepted                                                                                                                                                                                                                                                                                                                                                                                  |
| 11  | `ci`                 | GitHub, observed  | every check of the PR's last commit passed or was skipped; a cancelled check shows as cancelled, to run again, and not as failed                                                                                                                                                                                                                                                                      |
| 12  | `orchestrator-check` | file, attested    | a `check.json` is accepted for the last commit of the leaf's PR: it names every existing file the leaf changed as read, and ties each departure from the design to a question; a commit that reaches the PR asks for a new one                                                                                                                                                                        |
| 13  | `developer-review`   | GitHub, observed  | the PR, opened as a draft, was marked ready (or carries `github.reviewedLabel`), and no push reached it since; it is the developer's move once the agent reported, the orchestrator checked, no question of the leaf waits, and no review comment or request for changes of the developer waits for the orchestrator                                                                                  |
| 14  | `merged`             | GitHub, observed  | the PR is merged; it is the developer's move once they reviewed it, unless something is under way on the leaf: an agent at work, a question, their request waiting for the orchestrator, the orchestrator's check, the CI running, failed or cancelled, a leaf it needs not merged, a base other than the leaf's own branch; never for a draft. The other steps not done are listed on the merge card |

A branch several leaves target has its own checklist of five steps: the branch is
pushed, its leaves are merged, its pull request to the main branch exists, that PR's
checks pass, it is merged.

The gate waits for steps 1 to 7. It also refuses the commits no review saw (those that
came after the last reviewed commit and are no kept finding's commit) and a tracked file
left with an uncommitted edit; once open, it names the files Git does not track, which
the PR will not hold. A size over the limit keeps it closed, unless the developer
accepted that size (`lines --accepted`); once the leaf grows past the accepted size, it
closes again. An acceptance is compared with the size counted the way it was recorded:
weighted, or raw for a `size-acceptance.json` without `lineKind`, written before the
count had weights.

What `findings` checks: the reviewed diff starts at the leaf's merge base and ends on one
of its commits (a review run from the main checkout sees nothing of the leaf); each kept
finding has its own commit on the branch, that the other findings step did not keep,
looked up by its hash, then by its subject,
which survives a branch brought up to date; a skipped finding has a reason. What `report`
checks: its size equals the computed one, its moved lines are those declared with
`lines --moved`, and its `overLimitAcceptance` repeats the words recorded with
`lines --accepted`; its files are those of the diff; every existing
file changed outside what the plan gives the leaf is in `sharedFilesTouched`; its
findings counts equal the accepted files'; its `prUrl` is the pull request of the leaf's
branch.
