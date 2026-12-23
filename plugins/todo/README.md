# todo

Makes Claude work top-down: big picture first, then tasks and sub-tasks until each step is small enough to review in one sitting, agreed with you before any code is written. Claude keeps the remaining work as a numbered tree in a file per session, and `/todo` shows that tree in a panel, instantly, without going through the model.

- The rules Claude follows: [`rules/working-method.md`](rules/working-method.md). They are added to every conversation's context, once (again after a compaction). In Team and Enterprise organizations, where Claude Code's built-in `cc-plugin-sec-default` keeps a plugin out of that context, they are attached beside the first prompt of the session instead.
- The trees: `~/.claude/todo/<session-id>.md` (or `$CLAUDE_CONFIG_DIR/todo/` when that variable is set).
- Claude's replies end with a `Next:` line instead of the whole tree; type `/todo` to see it.
- Done items are struck through and stay in the tree. The `/todo` panel shows what's left first, with a thin line between its parts (each paragraph such as the goal or what's out of scope, then the « Todo items »), and folds the done items behind a « Done (n) » toggle, one per line. Claude offers to prune them once they reach 40 % of the items; you can also ask for it at any time ("prune the tree"), or press « Prune done items » in the `/todo` panel, which moves them to the « Done: » bullets at the top of the file without asking Claude.
- An item that isn't struck says only what's left. Once Claude's part is done and the rest is yours (a review, a merge), Claude strikes it and adds a "(you)" item for what you have left.

## Line limit (optional)

By default Claude gets no rule on line counts. Set one in `/config`, under the todo plugin:

- **Line limit per step** (`lineCap`): the most added or edited lines a step may have. Claude estimates before writing, re-checks while working, and stops to split the step with you past it. Empty: no limit.
- **Files left out of the line count** (`lineCapExcludedGlobs`): comma-separated globs, e.g. `**/*.css, **/*.snap, pnpm-lock.yaml`. Empty by default.
- **Line weights** (`lineCapWeights`): comma-separated `glob=weight` pairs, a weight from 0 to 1, the first matching glob winning; e.g. `**/*.stories.*=0.5`. Default: test files (`**/*.test.*`, `**/*.spec.*`, `tests/`, `__tests__/`, `test/`, `__mocks__/`) at 0.5.

The last two apply only when a limit is set. The rules Claude gets then: [`rules/line-cap.md`](rules/line-cap.md).

## Install

```
/plugin marketplace add ovski4/claude-plugins
/plugin install todo@ovski4
```

Then start a new session: the plugin loads when a session starts.
