# Spec — screenshot-catalog: file every screenshot with what it shows, so it can be reused

Written 2026-12-14. Name `screenshot-catalog`, folder layout and metadata shape confirmed by
the developer that day. The points left open then are settled in § 11.

Words used as in RFC 2119: **must**, **must not**, **should**, **may**.

## 1. Goal

Claude takes screenshots to check its work and to prove it on pull requests. Today they pile
up in flat folders, and a few weeks later nobody can tell what a picture shows, which code it
was taken on, or whether it is still true. So Claude takes them again, or worse, reuses one
that no longer matches the code.

`screenshot-catalog` does three things:

1. **Files** each set of screenshots in a folder per subject, with a `capture.json` that says
   what the pictures show, what rendered them, on which commit, and from which source files.
2. **Finds** the existing captures of a subject, and for each one says whether the code it was
   drawn from changed since.
3. **Tells Claude**, through its skill, to look before taking a screenshot, and to file every
   new one.

### 1.1 Non-goals

- It does not take screenshots. Each project keeps its own capture scripts (Playwright,
  Storybook, by hand); the plugin only files what they produce.
- It does not upload or publish. That is `github-pr-media-uploads`' job (§ 10).
- It cannot tell whether the data behind a screen changed (a local database, a seed). It says
  so in its answer instead of guessing (§ 6.2).
- Videos are out of version 1, and so is any image that is not a PNG (§ 11).
- It does not delete old captures. `find` lists them all, newest first.

## 2. Words

| Word         | Meaning                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| catalog      | The root folder of a project's captures (§ 3).                                                                            |
| subject      | One screen or component, in kebab-case, chosen by Claude the first time: `checkout-address-form`. One folder.             |
| capture set  | The screenshots taken in one run for one subject, with their `capture.json`. One folder under the subject.                |
| source paths | The files or folders the pictures are drawn from, relative to the repo root. They scope the "did the code change?" check. |
| verdict      | What `find` says about a capture set: `code unchanged`, `code changed` or `can't tell` (§ 6.2).                           |

## 3. Layout

```
<catalog root>/                          default .claude/local/screenshots/
  checkout-address-form/         one folder per subject
    subject.json                         the subject's sentence and source paths, reused by later captures
    2026-12-14-before-refactor/           one folder per capture set: <date>-<label>
      capture.json
      1-empty.png
      2-filled.png
    2026-12-20-after-refactor/
      …
```

- The root is `.claude/local/screenshots/` unless the repo's `.claude/screenshot-catalog.json`
  says otherwise (`{ "root": "docs/screenshots" }`), the same settings convention as
  `github-pr-media-uploads`.
- The settings' `root` must be a folder inside the repo, relative to its root, and not the repo
  itself: `.` or `../shared` is refused with a one-line error.
- `start` must warn when the root is not ignored by git (`git check-ignore`): screenshots hold
  real data and should not be committed by accident. A project that wants them committed sets
  the root on purpose and accepts the warning.
- `<date>` is the day the set was started (`YYYY-MM-DD`), `<label>` is kebab-case, chosen by
  Claude (`before-refactor`). A folder that already exists gets `-2`, `-3`.
- `subject.json`: `{ "about": "…", "source_paths": ["…"] }`. Written by the first `start` of a
  subject; a later `start` uses it for any flag left out, so a retake needs no re-research.

## 4. `capture.json`

```json
{
  "schema_version": 1,
  "taken_at": "2026-12-14T10:18:00+01:00",
  "about": "Address form of the checkout page, empty then filled",
  "git": {
    "commit": "4f2c9d1e7a…",
    "branch": "main",
    "dirty": false,
    "dirty_files": [],
    "source_paths": ["src/components/checkout"]
  },
  "source": {
    "kind": "app",
    "url": "http://localhost:3000/checkout",
    "served_from": "main checkout, npm run dev"
  },
  "application_data": {
    "organization": "acme",
    "user": "demo",
    "forced_flags": {}
  },
  "viewport": { "width": 1440, "height": 900, "device_scale_factor": 1 },
  "taken_by": "scripts/captureCheckout.mjs",
  "files": [
    {
      "name": "1-empty.png",
      "width": 1440,
      "height": 900,
      "about": "The form before anything is typed"
    },
    { "name": "2-filled.png", "width": 318, "height": 3004 }
  ]
}
```

| Field              | Required | Written by | Content                                                                                                                                                                         |
| ------------------ | -------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema_version`   | yes      | `start`    | `1`.                                                                                                                                                                            |
| `taken_at`         | yes      | `start`    | ISO time with offset, when the set was started.                                                                                                                                 |
| `about`            | yes      | caller     | One sentence: what the pictures show, for someone who opens only this file.                                                                                                     |
| `git.commit`       | yes      | `start`    | Full hash of `HEAD`.                                                                                                                                                            |
| `git.branch`       | yes      | `start`    | Branch name, or `null` on a detached `HEAD`.                                                                                                                                    |
| `git.dirty`        | yes      | `start`    | Whether any file under the source paths differed from `HEAD`, untracked files included.                                                                                         |
| `git.dirty_files`  | yes      | `start`    | Those files: `{ "path", "hash" }`, `hash` from `git hash-object`, `null` for a deleted file. Lets `find` tell "still the same uncommitted change" from "changed again" (§ 6.2). |
| `git.source_paths` | yes      | caller     | At least one path. Without them no verdict is possible.                                                                                                                         |
| `source.kind`      | yes      | caller     | `app` (a running application), `storybook` (a story), `figma` (a node exported from Figma), `other` (a PDF render, a terminal…).                                                |
| `source.*`         | no       | caller     | `app`: `url`, `served_from` (which checkout, which command). `storybook`: `url`, `story_id`. `other`: `description`.                                                            |
| `application_data` | no       | caller     | Free-form object, the project's own words: organization, account, forced flags, seed. Meaningful for `app`; a `storybook` set usually has none.                                 |
| `viewport`         | no       | caller     | CSS size of the window, and `device_scale_factor`.                                                                                                                              |
| `taken_by`         | no       | caller     | The script that took the pictures (repo-relative path), or `"by hand"`.                                                                                                         |
| `imported_at`      | no       | `start`    | Set when pictures taken earlier are filed (`--taken-at`): when they were filed. `taken_at` is then when they were taken.                                                        |
| `files`            | yes      | `finish`   | Every image of the folder: `name`, `width` and `height` in pixels read from the file. `about` per file is optional, set by the caller.                                          |

A `figma` set has no `git` block. Its `source` holds, written by `start` from Figma's API:
`file_key`, `node_id` (API form, `943:3`), `url`, `node_name`, `file_version`,
`file_last_modified`, and `node_hash`, the SHA-256 of the node's JSON as
`GET /v1/files/<key>/nodes?ids=<id>` returns it (`nodes[id].document`, full depth: instances
carry the content of their components, so a component change shows). `subject.json` keeps
`figma_url` instead of `source_paths`.

`finish` must refuse a `capture.json` with a missing required field, a `source.kind` outside
the list, a source path that does not exist at `start`, or a folder without any PNG.

## 5. Scripts

Node 20, no dependencies (PNG size read from the file's header), ES modules with `// @ts-check`,
like `github-pr-media-uploads`. Run from anywhere inside the repo; paths given to them are
relative to the current folder. They live in `skills/screenshot-catalog/scripts/`, logic in
`scripts/lib/`.

### 5.1 `start.mjs` — open a capture set, before the pictures are taken

```
node start.mjs <subject> <label> --source-kind app|storybook|figma|other
  [--about "<sentence>"] [--source-path <path>]... [--figma-url <link>] [--source '<json>']
  [--application-data '<json>'] [--viewport '<json>'] [--taken-by <path>]
```

- Creates the folder and writes `capture.json` without `files`. Git facts are read **now**,
  when they are true for the pictures about to be taken.
- `--about` and `--source-path` may be left out when `subject.json` exists; given, they also
  update it.
- `--taken-at <time> --commit <hash> [--branch <name>]`, together: files pictures taken
  earlier. The commit must be in the repo and hold every source path; the tree is recorded
  clean (`dirty: false`), which only the caller can vouch for. `finish` then skips its "did the
  source move since `start`?" check. Refused for a Figma export.
- Prints the folder's absolute path on the last line: the caller saves its pictures there.
- `figma`: `--figma-url` replaces `--source-path` (refused together); the node's fingerprint is
  read **now** with `FIGMA_TOKEN`.
- Exit codes: 1 wrong arguments or unreadable settings; 2 not inside a git repo, or inside one
  that has no commit yet; 3 Figma could not be read (no token, token refused, node gone).

### 5.2 `finish.mjs` — close it, once the pictures are saved

```
node finish.mjs <folder> [--file-about <name> "<sentence>"]...
```

- Lists the images of the folder, reads their size, writes `files`, checks the whole file (§ 4).
- Must refuse to close the set when the verdict of § 6.1, computed now, is not `code unchanged`:
  a source file changed since `start`, and nothing says whether the pictures were taken before
  or after. The changed files are printed; the pictures are taken again in a new set.
- Prints a one-line summary: subject, label, number of images, commit.
- Exit codes: 1 wrong arguments, a folder `start` didn't open, no PNG in it, an invalid
  `capture.json` (each problem printed), or source files changed since `start`.

### 5.3 `find.mjs` — what already exists, and can it be reused

```
node find.mjs [<subject>] [--path <source path>] [--text "<words>"] [--file <picture>]... [--json]
```

- Without arguments: every subject with its latest set. With a subject: all its sets. `--path`
  keeps the sets whose source paths contain or are inside that path. `--file <picture>` (repeatable) keeps the sets holding that picture. `--text` matches `about`,
  the subject and the label.
- One block per set, newest first: folder, date and age, `about`, `source.kind`, the verdict,
  and for `code changed` the changed files (at most 10, then a count).
- After the sets, a "Not filed" list: images outside any set, sets `finish` never closed, and
  sets whose `capture.json` is not JSON or breaks a rule of § 4. One such file must not stop
  the listing of the others.
- `--path .` from the repo's root keeps every set. A `--path` outside the repo is refused.
- `--json` prints the same as JSON, for scripts: `{ capture_sets: [{ subject, set, folder,
verdict, changed_files, reason, advice, capture }], not_filed: [] }`.
- Exit codes: 0 when the catalog was read, and also when it doesn't exist yet (a first run in a
  project must not fail); 1 wrong arguments or unreadable settings; 2 not inside a git repo.

## 6. The verdict

### 6.1 How it is computed

For the files under the set's source paths:

1. `git cat-file -e <commit>`. Missing (rebased away, shallow clone): **can't tell**, with the
   reason.
2. The files that differ now from what they were when the pictures were taken:
   - a file in `git diff --name-only <commit> -- <paths>` or untracked now, and not in
     `dirty_files`: changed;
   - a file in `dirty_files`: changed when its current `git hash-object` (or its absence)
     differs from the stored `hash`.
3. None: **code unchanged**. Some: **code changed**, with the list.

The working tree is compared, not only `HEAD`: an uncommitted change since the capture counts.

File names are read from git with `-z`, as they are on disk (without it git quotes and escapes
a name such as `café.tsx`), and source paths are passed with `--literal-pathspecs`: `[id].tsx`
is that file, not a pattern.

For a `figma` set, the node is read again and its `node_hash` compared: equal gives **design
unchanged**, different **design changed** (with the file's `lastModified`), and an error (no
`FIGMA_TOKEN`, token refused, node deleted, network) **can't tell** with the reason. Reading the
same node twice gave the same hash (checked on a real file on 2026-12-14).

### 6.2 How it is worded

- `storybook`: `code unchanged since 2026-12-14 (3 days): reusable.`
- `app` and `other`: `code unchanged since 2026-12-14 (3 days); the data it shows may have
changed (application_data: organization acme, user demo): reusable unless the
picture is about that data.` The skill tells Claude to reuse it unless the picture shows data
  the task is about (a date, a count, a status).
- `code changed`: `code changed since 2026-12-14 (3 days), 2 file(s): take it again.` Never
  reused for proof; it may still help to see the layout before a retake.
- `can't tell`: `can't tell whether the code changed: <reason>. Take it again.` Treated as
  `code changed`.
- `figma`: `design unchanged in Figma since 2026-12-14 (3 days): reusable.` or `design changed
in Figma since 2026-12-14 (3 days), file saved 2026-12-16: export it again.`

## 7. The skill

`skills/screenshot-catalog/SKILL.md`, model left to the session (judging whether a picture
still answers the question needs more than Haiku; the scripts give it the facts).

Its description must trigger **before** a screenshot is taken, not only when the user talks
about the catalog: "Use before taking any screenshot or screen capture of an app, a page or a
component, and right after taking one: finds existing captures that can be reused, and files
new ones with their commit and source."

What it says, in this order:

1. Before capturing, run `find.mjs` for the subject (or `--path` with the files of the screen).
   A `code unchanged` set that shows what is needed: reuse it, and tell the user its date and
   path. Otherwise capture.
2. Pick the subject (reuse an existing one when the screen is the same) and the source paths:
   the folders of the screen's components, not the whole frontend.
3. `start.mjs`, then the project's capture script with the printed folder as its output, then
   `finish.mjs`.
4. When naming a picture to the user, give its full path.
5. Never edit `capture.json` by hand except `about`; a wrong capture is taken again, not fixed.

`/screenshot-catalog` with no argument runs `find.mjs` and shows the result.

## 8. What stays in each project

- The capture scripts. They take an output folder as an argument (or an environment variable)
  instead of a fixed `shots/` path.
- The root, when the default does not suit (`.claude/screenshot-catalog.json`).
- What `application_data` holds.

## 9. Files of the plugin

```
plugins/screenshot-catalog/
  .claude-plugin/plugin.json
  README.md                        what it does, install, settings, the warning about real data
  SPEC.md                          this file
  skills/screenshot-catalog/
    SKILL.md
    scripts/start.mjs  finish.mjs  find.mjs
    scripts/lib/catalogRoot.mjs    root from settings, git-ignore check
    scripts/lib/captureFile.mjs    read, write, validate capture.json
    scripts/lib/gitFacts.mjs       commit, branch, dirty files with hashes
    scripts/lib/verdict.mjs        § 6
    scripts/lib/catalogListing.mjs the sets of a catalog, what is not filed, the filters of find
    scripts/lib/pngSize.mjs        width and height from the PNG header
    scripts/lib/figmaNode.mjs      a Figma node's link and fingerprint, read from Figma's API
    scripts/lib/commandLine.mjs    options and their values, shared by the three scripts
    tests/*.test.mjs               node --test, each on a temporary git repo
    tests/support.mjs              the temporary repo, a PNG writer, running a script
```

Plus a line in the repo's `README.md` table, an entry in `.claude-plugin/marketplace.json` and
a job in `.github/workflows/tests.yml`.

## 10. Other plugins

`github-pr-media-uploads` stays as it is. Later, if wanted, it may read `files[].about` or
`about` to suggest captions.

## 11. Points settled

Decided by the developer on 2026-12-14, each as proposed.

| #   | Question                                                                                        | Decision                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Wording of the `app` verdict (§ 6.2).                                                           | As written in § 6.2: "code unchanged…; the data it shows may have changed", reuse unless the picture shows data the task is about. |
| Q2  | Who calls `start` and `finish`: Claude around the capture script, or the capture script itself? | Claude. A project script can't reliably know where the plugin is installed; it only takes an output folder.                        |
| Q3  | Videos (before / after recordings).                                                             | Out of version 1. The format allows them later: `files` would accept `.mp4` with a duration instead of a size.                     |
| Q4  | `subject.json` (§ 3): worth it, or source paths given on every `start`?                         | Keep it: a retake is the common case, and finding the source paths again is the slow part.                                         |
| Q5  | Should `find` also list loose images left in the root by a script that skipped `start`?         | Yes, under "not filed", so they get noticed.                                                                                       |

## 12. Build order

Each leaf under 300 added lines, tests included.

1. Skeleton: `plugin.json`, `SKILL.md` frontmatter, the scripts with their usage comment and
   exit codes, lib signatures, test names only (about 120 lines).
2. `start` and `finish`: `catalogRoot`, `gitFacts`, `captureFile`, `pngSize`, with tests
   (about 250).
3. `find` and the verdict, with tests (about 250).
4. `SKILL.md` text and `README.md`, marketplace entry (about 150).
