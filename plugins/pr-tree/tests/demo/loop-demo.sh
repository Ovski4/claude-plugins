#!/bin/bash
# Usage: plugins/pr-tree/tests/demo/loop-demo.sh
#        PAUSE=1 plugins/pr-tree/tests/demo/loop-demo.sh   to watch it in a browser
# Plays the loop between the developer, the orchestrator and an agent on a throwaway
# repo built in a temporary folder: the story of tests/fixtures/week-planning is planned
# and approved, the developer picks the wave, the orchestrator is told by pr-tree wait
# and launches it, the leaf's agent asks a question in its report, the developer answers
# it, and the orchestrator applies the answer. The orchestrator only runs what wait
# tells it to.
# There is no browser click in a terminal: each move of the developer is sent as the
# page sends it, the same items in a POST to the server's inbox. GitHub is played by a
# stand-in, and the repo's remote is a folder: no real pull request, no network.
# The demo prints the page's address. With PAUSE=1 it waits for Enter before each step,
# so that the page can be watched following it in a browser.
# Nothing outside the temporary folder is touched; it is deleted at the end unless
# KEEP=1 is set.
set -euo pipefail

source "$(dirname "$0")/demoCommands.sh"
FIXTURE="$PLUGIN/tests/fixtures/week-planning"
export HOME="$DEMO/home"
REPO="$DEMO/repo"; PLAN="$REPO/.pr-tree/local/plans/NC-1499"
# quietly <words of the command>: a command of pr-tree whose answer another demo shows.
quietly() { "${PR_TREE[@]}" "$@" > /dev/null; }
# pause "<what is about to happen>": with PAUSE=1, waits for Enter.
pause() {
  [ "${PAUSE:-0}" = 1 ] || return 0
  read -r -p "Enter for: $1 " _
}

say "The story is planned and approved (see plan-demo.sh); its feature branches are on the remote"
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
git init --quiet --bare "$DEMO/remote.git"
git remote add origin "$DEMO/remote.git"
git push --quiet origin main
quietly plan init NC-1499 --title "Planning editor: see the week's planning day by day" --specs "$FIXTURE/specs/week-planning/specs.md"
cp "$FIXTURE/plan.json" "$PLAN/plan.json"
quietly plan render NC-1499
quietly plan approve NC-1499 --authorization "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves."
run branch NC-1499

say "The developer starts the server from the main checkout"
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
PORT=$(node --input-type=module --eval "import fs from 'node:fs'; console.log(JSON.parse(fs.readFileSync('$REPO/.pr-tree/local/server.json', 'utf8')).port)")
TOKEN=$(node --input-type=module --eval "import fs from 'node:fs'; console.log(JSON.parse(fs.readFileSync('$REPO/.pr-tree/local/server.json', 'utf8')).token)")
echo "The Follow view of the story: http://127.0.0.1:$PORT/?t=$TOKEN&story=NC-1499#follow"
run next NC-1499

# send_as_the_page '<items as JSON>': what the page's button sends, sent with curl.
send_as_the_page() {
  printf '$ curl -X POST http://127.0.0.1:%s/api/plans/NC-1499/inbox -H "X-Pr-Tree-Token: …" --data '\''%s'\''\n' "$PORT" "$1"
  curl --silent --show-error --fail-with-body -X POST "http://127.0.0.1:$PORT/api/plans/NC-1499/inbox" \
    -H "Content-Type: application/json" -H "X-Pr-Tree-Token: $TOKEN" --data "$1"
  echo
}
# start_waiting: the orchestrator's pr-tree wait, started before the developer's move,
# which ends it.
start_waiting() {
  "${PR_TREE[@]}" wait NC-1499 --timeout 60 --poll 1 > "$DEMO/wait.txt" &
  WAITING=$!
}
# end_of_waiting: prints what the wait ended on.
end_of_waiting() {
  wait "$WAITING"
  echo '$ pr-tree wait NC-1499 --timeout 60 --poll 1'
  cat "$DEMO/wait.txt"
}
# run_do_line_of <item type>: runs, one by one, the pr-tree commands of that item's
# "Do:" line in what the wait printed; the words of the line between them are for the
# orchestrator itself.
run_do_line_of() {
  grep -A 1 -E "^[0-9]+\. $1: " "$DEMO/wait.txt" | grep -E '^ +Do: ' | grep -oE 'pr-tree [^;]+' | while read -r -a words; do
    run "${words[@]:1}"
  done
}

pause "the developer picks the wave in the page"
say "The developer picks the wave: the page's \"Launch these leaves\" button sends this"
start_waiting
# The leaves the page ticks: the proposal of the wave, read from the state it draws.
PROPOSED=$(curl --silent "http://127.0.0.1:$PORT/api/plans/NC-1499/state" -H "X-Pr-Tree-Token: $TOKEN" | node --input-type=module --eval "
  import fs from 'node:fs'
  const state = JSON.parse(fs.readFileSync(0, 'utf8'))
  const pick = state.developerQueue.find((item) => item.type === 'pick-wave')
  console.log(JSON.stringify(pick.wave.proposed))")
send_as_the_page "[{\"type\":\"wave-picked\",\"leaves\":$PROPOSED}]"

pause "the orchestrator, told by pr-tree wait, launches the leaf"
say "The wait ends on the pick; the orchestrator runs what its Do: line says"
end_of_waiting
run_do_line_of launch

pause "the leaf's agent works, opens its draft pull request and asks a question"
say "The agent of the leaf 2.2 does its steps, opens its draft pull request, and asks a question in its report"
WORKTREE="$REPO/.pr-tree/local/worktrees/NC-1499-day-schedule-types"
BRANCH=NC-1518-day-schedule-types
cd "$WORKTREE"
quietly run setup
mkdir -p services/frontend/src/helpers/planning
echo 'export type DaySchedule = { baseMode: string }' > services/frontend/src/helpers/planning/planningTypes.ts
git add --all && git commit --quiet --message "feat(frontend): types of a day and of a week | NC-1518"
quietly run checks
for step in simplify review; do
  echo "{ \"step\": \"$step\", \"target\": { \"base\": \"$(git rev-parse origin/feature/NC-1518)\", \"head\": \"$(git rev-parse HEAD)\" }, \"findings\": [] }" > "$DEMO/$step.json"
  quietly findings "$step" "$DEMO/$step.json"
done
run gate
github_has_pull_request "$BRANCH" 2110 feature/NC-1518
cat > "$DEMO/report.json" <<'JSON'
{ "prUrl": "https://github.com/example-org/navixis/pull/2110", "diffLines": 1,
  "exports": [], "tests": [],
  "checks": [{ "command": "test -f services/frontend/src/helpers/planning/planningTypes.ts", "result": "passed" }],
  "findings": { "simplify": { "kept": 0, "skipped": 0 }, "review": { "kept": 0, "skipped": 0 } },
  "questions": [{ "id": "q1", "text": "Does a day without a slot keep its base mode?",
    "options": ["Yes, its base mode", "No, the mode of the day before"], "recommended": 0 }],
  "lockfileChanges": [], "sharedFilesTouched": [],
  "filesTouched": ["services/frontend/src/helpers/planning/planningTypes.ts"],
  "unsettledChoices": [], "briefProblems": [] }
JSON
run report "$DEMO/report.json"
cd "$REPO"

pause "the orchestrator, told by pr-tree wait, checks the report"
say "The wait ends on the report; the orchestrator checks what the report cannot prove"
start_waiting
end_of_waiting
run_do_line_of check-report
echo "{ \"head\": \"$(git rev-parse "$BRANCH")\", \"riskyDiffsRead\": [], \"drawingDepartures\": \"none\" }" > "$DEMO/check.json"
run check 2.2 --story NC-1499 --file "$DEMO/check.json"

pause "the developer answers the question in the page"
say "The developer answers in the leaf's panel: its \"Send the answer\" button sends this"
start_waiting
send_as_the_page '[{"type":"answer","question":"2.2/1","option":0,"words":"A day keeps its base mode until a slot changes it."}]'

pause "the orchestrator, told by pr-tree wait, applies the answer"
say "The wait ends on the answer; the orchestrator acts on it, which asks for no change here"
end_of_waiting
run question apply NC-1499 2.2/1 --how no-change
run next NC-1499

pause "the end of the demo, which stops the server"
