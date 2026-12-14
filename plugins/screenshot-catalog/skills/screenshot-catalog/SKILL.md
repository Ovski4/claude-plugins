---
name: screenshot-catalog
description: Use before taking any screenshot or screen capture of an app, a page or a component, and right after taking one. Finds the existing captures of that screen and says whether the code they show changed since, so a still-valid one is reused instead of taken again; files each new set in a folder per subject with its commit, its source files and what rendered it. Also use when the user asks what screenshots exist, or whether one is still up to date.
argument-hint: "[<subject>] [--path <source path>] [--text <words>]"
---

# Screenshots filed by subject, reused when the code did not change

Every set of screenshots goes in the repo's catalog, `.claude/local/screenshots/` unless the
repo's `.claude/screenshot-catalog.json` names another folder:

```
<catalog>/<subject>/<date>-<label>/capture.json, 1-empty.png, 2-filled.png
```

`capture.json` says what the pictures show, the commit and the source files they were drawn
from, and what rendered them. The scripts write it and read it; they take no screenshot
themselves. Run them from inside the repo.

Called as `/screenshot-catalog`, with or without arguments: run
`node ${CLAUDE_SKILL_DIR}/scripts/find.mjs` with the same arguments and show its output.

## 1. Before a screenshot: look for one that already exists

Run `node ${CLAUDE_SKILL_DIR}/scripts/find.mjs --path <a source file or folder of the screen>`,
or `find.mjs <subject>` when you know the subject, or `find.mjs --text "<words>"`, or
`find.mjs --file <picture>...` to judge given pictures (before putting them on a pull request). Without
arguments it lists the latest set of each subject.

Each set comes with a line starting with `→`:

| The line says                                          | Do                                                                                                                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `code unchanged … : reusable.`                         | Reuse it when it shows what you need (same state of the screen, same window size). Open the PNG to check.                                    |
| `code unchanged …; the data it shows may have changed` | Reuse it unless the point of the picture is a value that data drives (a date, a count, a status). The line names the data it was taken with. |
| `code changed … : take it again.`                      | Don't use it as proof. The files listed under it are the ones that changed. Looking at it to know the layout before taking it again is fine. |
| `can't tell … Take it again.`                          | Same as code changed.                                                                                                                        |
| `design unchanged in Figma … : reusable.`              | A Figma export whose node still draws the same thing: reuse it.                                                                              |
| `design changed in Figma … : export it again.`         | The designer changed the node since: export it again before relying on it.                                                                   |

Judging a Figma export reads Figma with `FIGMA_TOKEN`. Without it, the line says `can't tell`.

When you reuse a set, tell the user: which one, its date and its full path. Don't present an
older picture as taken now.

The verdict only covers the set's source paths. When the screen also depends on code outside
them (a shared component, a style sheet), check that code yourself, or take the picture again.

`find.mjs` ends with a "Not filed" list when the catalog holds images outside any set, a set
that was opened and never closed, or a set whose `capture.json` can't be read. Tell the user;
don't rely on those pictures.

## 2. Taking new screenshots

1. **Subject.** Reuse the subject of an earlier set when the screen or component is the same;
   else pick a kebab-case name for it (`checkout-address-form`). One subject per screen
   or component, not per task.
2. **Open the set, before taking any picture**, so that the commit and the uncommitted files it
   records are the ones the pictures show:

   ```
   node ${CLAUDE_SKILL_DIR}/scripts/start.mjs <subject> <label> --source-kind app|storybook|other \
     --about "<one sentence>" --source-path <path> [--source-path <path>]... \
     [--source '<json>'] [--application-data '<json>'] [--viewport '<json>'] [--taken-by <path>]
   ```

   - `<label>`: this set, kebab-case (`before-refactor`, `empty-state`).
   - `--about`: what the pictures show, for someone who opens only that file.
   - `--source-path`: the files or folders the screen is drawn from, relative to the current
     folder. Narrow: the folders of the screen's components, not the whole frontend. Too wide,
     and every unrelated commit makes the set read "code changed"; too narrow, and a real
     change is missed.
   - `--about` and `--source-path` are needed the first time a subject is captured. Later sets
     reuse them when left out; given again, they replace them for the next sets.
   - `--source-kind`: `app` for a running application, `storybook` for a story, `figma` for a
     node exported from Figma, `other` for the rest (a PDF render, a terminal).
   - For a Figma export, give `--figma-url <link of the node>` instead of `--source-path`: a
     drawing comes from no code. `start.mjs` reads the node from Figma with `FIGMA_TOKEN` and
     keeps a fingerprint of it; exit code 3 when Figma can't be read. Leave out
     `--application-data`.
   - `--source`: what rendered it. `app`: `{"url":"…","served_from":"main checkout, npm run dev"}`.
     `storybook`: `{"url":"…","story_id":"…"}`. `other`: `{"description":"…"}`.
   - `--application-data`: the data on screen, in the project's words:
     `{"organization":"…","user":"…","forced_flags":{}}`. Leave it out for Storybook.
   - `--viewport`: `{"width":1440,"height":900,"device_scale_factor":1}`.
   - `--taken-by`: the capture script's path, or `"by hand"`.

   The last line it prints is the set's folder.

3. **Take the pictures into that folder**, as PNG files, with the project's own capture script
   or tool. Number the names in reading order (`1-empty.png`, `2-filled.png`). Don't change
   the code between `start.mjs` and the last picture.
4. **Close the set:** `node ${CLAUDE_SKILL_DIR}/scripts/finish.mjs <folder>`, with
   `--file-about <name> "<sentence>"` for each picture the set's sentence doesn't describe well
   enough. It records each PNG with its size, and exits 1 with the list of problems when
   something is missing.
   - It also exits 1 when a source file is no longer as `start.mjs` recorded it, and names
     the files. Nothing says whether the pictures show the code before or after that change:
     open a new set and take them again. Don't undo the change just to make it pass.

When you name a picture to the user, give its full path.

## Rules

- Never write or fix `capture.json` by hand, except its `about` sentences. Pictures taken on
  the wrong commit or the wrong data are taken again in a new set.
- Pictures taken earlier are filed with `start.mjs … --taken-at <time> --commit <hash>
[--branch <name>]`, never with a plain `start.mjs`, which would record today's commit. Only
  when the commit they were taken on is known for sure (printed at the time, not guessed from a
  date) and no source file had uncommitted changes then. Otherwise don't file them, and tell
  the user.
- `start.mjs` warns when git does not ignore the catalog. Screenshots can hold real data
  (names, addresses, readings): relay the warning to the user, and don't stage or commit
  catalog files unless they ask.
- The scripts delete nothing. Don't delete older sets unless the user asks.
