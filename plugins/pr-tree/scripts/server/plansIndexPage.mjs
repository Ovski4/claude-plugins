// @ts-check
// The server's home page when the clone holds several plans: the stories, each with
// where its plan stands and a link to its page. Plain HTML, without a script: it is read
// in the repo's language, and drawn again at each visit.
import { buildFaviconLink, readPageFile } from "../lib/standalonePage.mjs"
import { PAGE_TEXTS } from "../page/pageTexts.mjs"

const TEXTS = {
  en: {
    subject: "The plans of this clone",
    story: "Story",
    plan: "Plan",
    leaves: "Leaves",
    changed: "Last change",
    approved: "Approved",
    "changed-since-approval": "Changed since its approval",
    unusable: "plan.json cannot be read",
  },
  fr: {
    subject: "Les plans de ce clone",
    story: "Story",
    plan: "Plan",
    leaves: "Feuilles",
    changed: "Dernier changement",
    approved: "Approuvé",
    "changed-since-approval": "Modifié depuis son approbation",
    unusable: "plan.json est illisible",
  },
}

/** @param {string} text */
const escapeHtml = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

/**
 * @typedef {{ story: string, isUsable: false } | { story: string, isUsable: true, title: string, approval: "never-approved" | "approved" | "changed-since-approval", leafCount: number, changedAt: string }} ListedPlan
 * A story of the clone and where its plan stands; `isUsable` is false for a plan.json
 * that cannot be read, which has nothing else to show.
 */

/**
 * @param {object} input
 * @param {"fr" | "en"} input.language the repo's
 * @param {ListedPlan[]} input.plans
 * @param {string} input.token the server's, which each link carries
 * @returns {string} the page, as the text of one HTML file
 */
export function buildPlansIndexPage({ language, plans, token }) {
  // The page's name and the word for a draft are those of a story's page.
  const texts = {
    ...TEXTS[language],
    title: PAGE_TEXTS[language]["page.title"],
    "never-approved": PAGE_TEXTS[language]["approval.never-approved"],
  }
  const rows = plans.map((plan) => {
    const link = `<a href="/?t=${encodeURIComponent(token)}&amp;story=${encodeURIComponent(plan.story)}">${escapeHtml(plan.story)}</a>`
    return plan.isUsable
      ? `<tr><td>${link} — ${escapeHtml(plan.title)}</td><td>${texts[plan.approval]}</td><td>${plan.leafCount}</td><td>${plan.changedAt.slice(0, 10)}</td></tr>`
      : `<tr><td>${link}</td><td colspan="3">${texts.unusable}</td></tr>`
  })
  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${texts.title}</title>
    ${buildFaviconLink()}
    <style>
${readPageFile("pageBase.css")}
.plans-index { width: 100%; border-collapse: collapse; }
.plans-index th, .plans-index td { padding: 8px 12px; border-bottom: 1px solid var(--border); text-align: left; }
    </style>
  </head>
  <body>
    <main>
      <header class="page-header">
        <div>
          <h1>${texts.title}</h1>
          <p class="page-subject">${texts.subject}</p>
        </div>
      </header>
      <section class="card">
        <table class="plans-index">
          <thead><tr><th scope="col">${texts.story}</th><th scope="col">${texts.plan}</th><th scope="col">${texts.leaves}</th><th scope="col">${texts.changed}</th></tr></thead>
          <tbody>
            ${rows.join("\n            ")}
          </tbody>
        </table>
      </section>
    </main>
  </body>
</html>
`
}
