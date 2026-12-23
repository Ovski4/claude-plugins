# Working on pr-tree's code

Where each part of the plugin is, and how to run its tests. What pr-tree does is in the [README](README.md); its full design, in [SPEC.md](SPEC.md).

## The code

```
bin/pr-tree.mjs           the command
instructions/             all an orchestrator reads to plan a story (plan.md) and to run it (run.md)
docs/                     the reference: planning, the server, the commands, the settings, the files, the steps
adapters/                 per AI tool: how it loads the instructions and starts an agent
  claude-code/              its two skills, and the entry of the settings' `tools` that init writes
scripts/
  cli.mjs                 finds the command asked, turns how it stops into an exit code
  commands/               one file per command: reads, calls lib, writes, prints
  lib/                    one module per job
    settings.mjs            the repo's settings and the developer's preferences
    mainCheckout.mjs        the main checkout, and the leaf of the current branch
    plan.mjs                the plan's types and shape; where plans and leaves are kept
    planSources.mjs         the approved specs a plan is built on
    planBrief.mjs           plan-brief.md
    planRules.mjs           the rules of a plan: pure, the plan and the facts in, the broken rules out
    planRules/              the rules by group, and their catalog (id, group, sentence)
    targetBranches.mjs      the branch each leaf's PR targets
    planRender.mjs          a render: the facts gathered, the result kept
    approval.mjs            the approval's hash, and whether it still stands
    planSummary.mjs         plan.md
    planIndex.mjs           the index of the plans of the clone
    briefFixed.mjs          the fixed text of the briefs and its required slots
    brief.mjs, briefFiles.mjs  a leaf's brief, and the briefs on disk
    planPageData.mjs        what the page draws of a plan
    standalonePage.mjs      the page as one HTML file
    planPage.mjs            what the page draws: the plan, and what the Follow view needs
    launches.mjs            the launch register (read)
    gitFacts.mjs            the only module that runs Git
    githubFacts.mjs         the only module that runs gh: the pull requests of the plan's branches, their review threads
    githubCache.mjs         github.json, github-review-threads.json: what GitHub last said, and when to ask again
    neededMerges.mjs        asks GitHub at once about the needed leaves a command is about to refuse a leaf for
    processesOfFolder.mjs   the only module that runs ps and lsof: the processes that run from a worktree
    reviewComments.mjs      the developer's review comments that wait for the orchestrator; the « 🤖 » marker
    factsOfPlan.mjs         everything known of a plan, read once: Git, the files, GitHub
    countLeafLines.mjs      a leaf's size, and where it stands against the target and the limit
    commandPlaceholders.mjs the placeholders of setup and check commands
    runs.mjs                runs.jsonl; runs the configured commands
    captures.mjs            the "before" captures, and the images of a leaf's questions
    findings.mjs            checks a findings file
    report.mjs              checks a report
    questionEvidence.mjs    what a question of a report shows, and what its leaf's kind asks for
    stepCatalog.mjs         the 14 steps, declared once
    steps/                  the rule of each step
    leafFacts.mjs           everything known of one leaf, read once
    computeState.mjs        facts in, state out: pure
    integrationSteps.mjs    the checklist of a branch several leaves target
    leafStatus.mjs          a leaf's status, from its checklist
    developerQueue.mjs      what waits for the developer, in order
    developerMoveOfLeafStatus.mjs  the leaf statuses that are the developer's move, for the queue and the page
    pullRequestsWaitingOnOthers.mjs  the open pull requests that are not the developer's move, and why
    prContext.mjs           the "where we are" block of a pull request
    orchestratorQueue.mjs   what waits for the orchestrator, in order, with what to run
    orchestratorQueueOfBranches.mjs  its items about the leaves' branches: launches, merges, clean-up
    drift.mjs, driftText.mjs  what departs from the plan, and its text
    statusText.mjs          the state as text
    gate.mjs                what the gate waits for
    shape.mjs               checks the shape of a JSON file, lists every problem by its field
    jsonFiles.mjs           reads checked JSON files and JSON-lines files
    commandFailure.mjs      how a command stops, with the exit code that tells why
  server/                 the server of `serve`: the routes, the state of a story computed in
                          a process of its own, its stream of events, server.json
  page/                   the page: page.html, its styles, its texts in French and English,
                          and its scripts, modules pasted into the file as one script
templates/brief-fixed.md  the default fixed text of the briefs, written by init
tests/
  *.test.mjs              unit tests of the pure modules; functional tests that run each
                          command as a process in a Git repo built in a temporary folder;
                          tests of the page in a document without a browser (jsdom)
  e2e/                    the page opened in Firefox (Playwright): written by the real commands,
                          and served by the real server while GitHub changes
  fixtures/week-planning/ the breakdown of a real story, for the acceptance tests and the demo
  support/                the temporary repo, the plan fixtures, a real leaf (NC-1435), and
                          fakeGh/, the stand-in for gh that answers from files
  coverage/               istanbul on ES modules: a loader hook, and the run under nyc
  demo/                   the journeys of "Try it", and what they share
```

## Tests

```
npm install           # development dependencies only: nyc, istanbul's instrumenter, typescript, jsdom, playwright
npm test              # node --test
npm run coverage      # the tests under nyc; fails under 100 % of statements, branches, functions, lines
npm run typecheck     # tsc on the JSDoc types
npx playwright install firefox   # once, for the next command
npm run e2e           # the page in Firefox; not part of the coverage figure
```
