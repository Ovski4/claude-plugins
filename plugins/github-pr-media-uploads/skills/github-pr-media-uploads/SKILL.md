---
name: github-pr-media-uploads
description: Put validation screenshots (PNG captures of the work, taken with Playwright or by hand) or videos (.mp4, .mov, .webm) in the description of a GitHub pull request or in one of its review comments, uploaded from a browser signed in to the user's GitHub account. Use when the user asks to put screenshots, captures, videos, screen recordings or visual proof on a PR or a review comment. Nothing is written before the user's OK.
argument-hint: <owner/repo> <pr-number> [--comment <id>] <file>...
model: haiku
---

# Screenshots and videos in a GitHub pull request

GitHub's API cannot upload a file: only its web page can. The scripts drive a Chromium browser
signed in to the user's GitHub account, and the files go through the page's own upload, as if
the user had dropped them in a comment box. Nothing is added to the repo.

The description is changed under the user's name: only after the user has seen the block of
screenshots and videos and said yes, for this pull request. An earlier yes doesn't cover the next one.

## First use: sign in

Run `node ${CLAUDE_SKILL_DIR}/scripts/login.mjs`.

- The first run installs Playwright and its Chromium in the plugin's data folder (a minute or
  two), then opens a window on GitHub's sign-in page.
- Tell the user to sign in there, two-factor step included, and wait: the script ends on its own
  once they are signed in, and prints the GitHub login. The window closes by itself.
- Exit code 1: the window was closed, or 10 minutes passed, before signing in. Ask the user
  whether to try again.

The data folder holds the GitHub session: whoever copies it can act as the user. Never copy it,
print its contents, or put it in a repo.

## Putting screenshots and videos in the description

1. Write one short caption per file: what it shows, in the language of the text it goes into,
   the description or the comment (`Éditeur, mode Continu`).
2. From the root of the pull request's repo, run `node ${CLAUDE_SKILL_DIR}/scripts/prepare.mjs <owner/repo> <pr-number> <file> "<caption>" [<file> "<caption>"...]`,
   in the order the files should appear. A file is a PNG screenshot or a video (`.mp4`, `.mov`,
   `.webm`).
   - It uploads the files and prints the block and where it goes. The script
     decides the place: don't move the block, don't edit the description yourself.
   - Exit code 1 for a missing file, another file type, an image over 10 MB or a video over
     100 MB: tell the user which file and why, as printed. A video over 10 MB only prints a
     warning: GitHub refuses it on a free plan, and the upload then fails with exit code 3.
   - Exit code 1 also when a picture sits next to a `capture.json`: it was filed by the
     screenshot-catalog plugin and may show code that changed since. Check it first:
     - with the screenshot-catalog skill available, run its `find.mjs --file <picture>...`.
       Only pictures it says are unchanged (code or design) go on the pull request; for the
       others, tell the user and take them again. Then run `prepare.mjs` again with
       `--catalog-checked`.
     - without that skill, tell the user the pictures come from a catalog this session can't
       check, and add `--catalog-checked` only on their OK.
   - Exit code 2: the browser is signed out. Run `login.mjs` as above, then `prepare.mjs` again.
   - Exit code 3: an upload didn't finish in time. Tell the user, with the warning if one was
     printed for that file.
3. Show the user the printed block and the paths of the files, and ask whether to write it.
4. On their yes, run `node ${CLAUDE_SKILL_DIR}/scripts/apply.mjs <owner/repo> <pr-number>`.
   Exit code 2: someone changed the description in between. Run `prepare.mjs` again, and ask
   again.

## Adding screenshots and videos to a review comment

A review comment is a comment on a line of the changes; its link ends with `#r<id>`. Same steps,
with `--comment <id>` right after the pull request number, in both scripts:

- `prepare.mjs <owner/repo> <pr-number> --comment <id> <file> "<caption>"...` puts the block
  at the end of the comment when the signed-in user wrote it, else in a reply in its thread. It
  prints which one.
- `apply.mjs <owner/repo> <pr-number> --comment <id>` on the user's yes.

To choose the place in advance, the description holds a `<!-- screenshots -->` line where the
block goes, or the placeholder the repo names in `.claude/github-pr-media-uploads.json` (or
`.claude/github-pr-screenshots.json`, the plugin's former name). Running
the skill again on the same pull request replaces the block of the earlier run.
