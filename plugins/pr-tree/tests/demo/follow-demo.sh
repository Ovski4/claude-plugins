#!/bin/bash
# Usage: plugins/pr-tree/tests/demo/follow-demo.sh
#        PAUSE=1 plugins/pr-tree/tests/demo/follow-demo.sh   to watch it in a browser
# Shows the Follow view's server on a throwaway repo built in a temporary folder: the
# story of tests/fixtures/week-planning is planned and approved, its first leaf is
# written, then its pull request is opened, sees a check cancelled, is marked ready and
# is merged. After each change the demo asks the running server what it shows. GitHub is
# played by a stand-in: no real pull request, no network.
# The demo prints the page's address. With PAUSE=1 it waits for Enter before each
# change, so that the page can be watched following it in a browser.
# Nothing outside the temporary folder is touched; it is deleted at the end unless
# KEEP=1 is set.
set -euo pipefail

source "$(dirname "$0")/demoCommands.sh"
FIXTURE="$PLUGIN/tests/fixtures/week-planning"
export HOME="$DEMO/home"
REPO="$DEMO/repo"; PLAN="$REPO/.pr-tree/local/plans/NC-1499"
BRANCH=NC-1518-day-schedule-types; BASE=feature/NC-1518; WORKTREE="$DEMO/NC-1499-day-schedule-types"
# quietly <words of the command>: a command of pr-tree whose answer another demo shows.
quietly() { "${PR_TREE[@]}" "$@" > /dev/null; }
# pause "<what is about to change>": with PAUSE=1, waits for Enter.
pause() {
  [ "${PAUSE:-0}" = 1 ] || return 0
  read -r -p "Enter for: $1 " _
}

say "The story is planned and approved, and its first leaf written up to the gate (see plan-demo.sh and core-demo.sh)"
mkdir -p "$HOME"
create_repo_of_week_planning
quietly init
# The fixture's settings, plus a check to run, and GitHub asked again at every reading:
# a real repo keeps an answer of GitHub for a minute.
SETTINGS="$FIXTURE/settings.json" node --input-type=module --eval "
  import fs from 'node:fs'
  const settings = JSON.parse(fs.readFileSync(process.env.SETTINGS, 'utf8'))
  settings.packages.frontend.checks = ['test -f services/frontend/src/helpers/planning/planningTypes.ts']
  settings.github = { pollSeconds: 0 }
  fs.writeFileSync('.pr-tree/settings.json', JSON.stringify(settings, null, 2))"
git add --all && git commit --quiet --message "chore: pr-tree settings"
quietly plan init NC-1499 --title "Planning editor: see the week's planning day by day" --specs "$FIXTURE/specs/week-planning/specs.md"
cp "$FIXTURE/plan.json" "$PLAN/plan.json"
quietly plan render NC-1499
quietly plan approve NC-1499 --authorization "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves."
# The launch is written by hand: the command that writes it (launch) is not built yet.
git branch "$BASE"
git worktree add --quiet "$WORKTREE" -b "$BRANCH" "$BASE"
printf '{"leaf":"2.2","at":"%s","slot":0,"briefHash":"demo","kind":"first-run","branch":"%s","worktree":"%s","base":"%s"}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" "$BRANCH" "$WORKTREE" "$BASE" > "$PLAN/launches.jsonl"
cd "$WORKTREE"
quietly run setup
mkdir -p services/frontend/src/helpers/planning
echo 'export type DaySchedule = { baseMode: string }' > services/frontend/src/helpers/planning/planningTypes.ts
git add --all && git commit --quiet --message "feat(frontend): types of a day and of a week | NC-1518"
quietly run checks
for step in simplify review; do
  echo "{ \"step\": \"$step\", \"target\": { \"base\": \"$(git rev-parse "$BASE")\", \"head\": \"$(git rev-parse HEAD)\" }, \"findings\": [] }" > "$DEMO/$step.json"
  quietly findings "$step" "$DEMO/$step.json"
done
run gate

say "The developer starts the server from the main checkout; it reads, and changes nothing"
cd "$REPO"
"${PR_TREE[@]}" serve --port 0 > "$DEMO/server.log" &
SERVER=$!
# The server is waited for before the folder goes: it may be reading the repo.
trap 'kill "$SERVER" 2> /dev/null; wait "$SERVER" 2> /dev/null; [ "${KEEP:-0}" = 1 ] || rm -rf "$DEMO" || true' EXIT
TENTHS_OF_SECOND_WAITED=0
until [ -s "$DEMO/server.log" ]; do
  TENTHS_OF_SECOND_WAITED=$((TENTHS_OF_SECOND_WAITED + 1))
  if ! kill -0 "$SERVER" 2> /dev/null || [ "$TENTHS_OF_SECOND_WAITED" -gt 100 ]; then
    echo "The server did not start within 10 seconds." >&2; exit 1
  fi
  sleep 0.1
done
cat "$DEMO/server.log"
# shown_by_the_server: what the page of the story draws now, asked to the server as the
# page asks it: whose move it is, then the leaf 2.2 and the steps GitHub proves. The
# server answers with a state it read less than a second ago when it has one: the demo
# lets that second pass, so that what it prints was read after the change.
shown_by_the_server() {
  sleep 1.1
  SERVER_FILE="$REPO/.pr-tree/local/server.json" node --input-type=module --eval "
    import fs from 'node:fs'
    const { port, token } = JSON.parse(fs.readFileSync(process.env.SERVER_FILE, 'utf8'))
    const answer = await fetch('http://127.0.0.1:' + port + '/api/plans/NC-1499/state', {
      headers: { 'x-pr-tree-token': token },
    })
    if (!answer.ok) throw new Error('The server answered ' + answer.status + ': ' + (await answer.text()))
    const state = await answer.json()
    const leaf = state.groups.flatMap((group) => group.leaves).find((each) => each.id === '2.2')
    const stateOf = (stepId) => stepId + ' ' + leaf.steps.find((step) => step.id === stepId).state
    console.log('  yours: ' + (state.developerQueue.map((item) => item.type + ' #' + item.prNumber).join(', ') || 'nothing'))
    console.log('  leaf 2.2: ' + leaf.status + ' (' + ['pr', 'ci', 'developer-review', 'merged'].map(stateOf).join(', ') + ')')
    console.log('  leaves merged: ' + state.counts.merged + ' of ' + state.counts.leaves)"
}
shown_by_the_server

pause "the agent opens its draft pull request and reports"
say "The agent opens its draft pull request and reports: its part is done"
github_has_pull_request "$BRANCH" 2110 "$BASE"
cat > "$DEMO/report.json" <<'JSON'
{ "prUrl": "https://github.com/example-org/navixis/pull/2110", "diffLines": 1,
  "exports": [], "tests": [],
  "checks": [{ "command": "test -f services/frontend/src/helpers/planning/planningTypes.ts", "result": "passed" }],
  "findings": { "simplify": { "kept": 0, "skipped": 0 }, "review": { "kept": 0, "skipped": 0 } },
  "questions": [], "lockfileChanges": [], "sharedFilesTouched": [],
  "filesTouched": ["services/frontend/src/helpers/planning/planningTypes.ts"],
  "unsettledChoices": [], "briefProblems": [] }
JSON
(cd "$WORKTREE" && quietly report "$DEMO/report.json")
shown_by_the_server

pause "the orchestrator checks what the report cannot prove"
say "The orchestrator reads what the leaf changed and says so: the review is the developer's move"
run check 2.2
echo "{ \"head\": \"$(git -C "$REPO" rev-parse "$BRANCH")\", \"riskyDiffsRead\": [], \"drawingDepartures\": \"none\" }" > "$DEMO/check.json"
run check 2.2 --file "$DEMO/check.json"
shown_by_the_server

pause "a check of the pull request is cancelled"
say "A check is cancelled: shown as cancelled, to run again, and not as failed"
github_has_pull_request "$BRANCH" 2110 "$BASE" "{ checks: [buildCheckRun('lint', 'SUCCESS'), buildCheckRun('storybook', 'CANCELLED')] }"
shown_by_the_server

pause "the checks pass and the developer marks the pull request ready"
say "The checks pass again and the developer marks it ready: that is what counts it as reviewed"
READY="isDraft: false, events: [buildReadyEvent('$(date -u +%Y-%m-%dT%H:%M:%SZ)')]"
github_has_pull_request "$BRANCH" 2110 "$BASE" "{ $READY }"
shown_by_the_server

pause "the pull request is merged"
say "The pull request is merged"
github_has_pull_request "$BRANCH" 2110 "$BASE" "{ $READY, state: 'MERGED', mergedAt: '$(date -u +%Y-%m-%dT%H:%M:%SZ)' }"
shown_by_the_server

pause "the end of the demo, which stops the server"
