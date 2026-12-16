# Planning a story

The commands that take a story from approved specs to an approved plan, and what each checks. The orchestrator runs them; the developer's side is in [Your first story](../README.md#your-first-story).

Part of the reference of [pr-tree](../README.md).

```
pr-tree init                                   once per repo
pr-tree plan init SHOP-42 --title "…" --specs <specs.md>…
   … the orchestrator reads plan-brief.md and the code, and fills plan.json …
pr-tree plan render SHOP-42                    until no rule is broken
pr-tree snapshot SHOP-42                       the developer opens snapshot.html
   … they paste the page's corrections in the conversation; the orchestrator applies
     them to plan.json, renders with --corrected <leaf> for each corrected leaf, and
     writes the page again …
pr-tree plan approve SHOP-42 --authorization "<the developer's own words>"
```

- **The sources are approved specs files** (see [The specs file of a story](../README.md#the-specs-file-of-a-story)): a draft
  is refused. Each is copied into the plan folder. Jira is not read yet: `--title` names the story.
- **`plan render` checks the plan against the rules** and lists every broken one with
  its id (`F2 (2.3, 4.1): …`). The rules, each in one sentence, are in `plan-brief.md`
  and in `scripts/lib/planRules/ruleCatalog.mjs`: what a leaf says by itself (L1 to L6,
  O1), the files the leaves own (F1 to F3), the needs, the waves and stacking (N1 to N3,
  S1, X1), the plan's settings, tool and questions (P1, T1, Q1), and what a model may
  not change (K1: a leaf the developer decided; K2: a launched leaf). It also writes the
  brief of each leaf, from `.pr-tree/brief-fixed.md` and the leaf's entry.
- **The branch a leaf's PR targets is computed**, never written in the plan. By default
  (`targets: "story"` in the plan's settings) every leaf goes to the story's feature
  branch, or to the main branch when the plan has a single leaf. With
  `targets: "sub-task"`: the feature branch of its sub-task when that sub-task has
  several leaves, the story's feature branch when every sub-task has a single leaf, the
  main branch otherwise.
- **`snapshot.html` is one file that opens without a server**, and is not live: it shows
  the plan as it was last rendered, and `pr-tree snapshot` is run again after each render. The
  developer reads each leaf and its brief there, ticks what they read, answers the
  plan's questions and writes their corrections. The page writes no file: it builds the
  text they paste in the conversation, for their corrections and for their approval.
  The bar counts the leaves read over those that can be ticked ("8 / 8 checked · 2
  waiting"). A leaf whose brief file was edited by hand since pr-tree wrote it says so:
  it cannot be ticked, and the approval is not offered, until `plan render` runs again.
- **An approval stands for the plan as it was**: `plan.json` carries a hash of itself,
  and any change afterwards makes the plan a draft again, to render and approve again.
