// @ts-check
// Every text the page shows, in each language the developer can read it in. The file is
// pasted into the page as a plain script, without its "export" words, and the scripts
// that compose a text for the page take their words here too. Nothing here touches the
// page, so that the tests can load it.
// A name in braces is replaced when the text is shown: "{date}". A text that counts
// something has two forms, "<name>.one" and "<name>.several".
// The length of this file is not complexity: it is a dictionary.

/** The languages of the page, each under the name its own speakers give it. */
export const PAGE_LANGUAGES = { fr: "Français", en: "English" }
/** @typedef {keyof typeof PAGE_LANGUAGES} PageLanguage */

/** @type {Record<PageLanguage, Record<string, string>>} */
export const PAGE_TEXTS = {
  fr: {
    "page.title": "Arbre des PRs",
    "page.subject": "{key} — {title}",
    "header.builtOn": "Sur quoi le plan est construit",
    "approval.never-approved": "Brouillon",
    "approval.approved": "Plan approuvé le {date}",
    "approval.changed-since-approval":
      "Brouillon — modifié depuis son approbation du {date}",
    "fingerprint.commit": "commit {commit}",
    "fingerprint.noCommit": "pas encore approuvé : aucun commit de référence",
    "fingerprint.specs": "specs {file}, approuvées le {date}",
    "fingerprint.tool": "outil {tool}",
    "settings.title": "Paramètres",
    "settings.language": "Langue",
  },
  en: {
    "page.title": "PR tree",
    "page.subject": "{key} — {title}",
    "header.builtOn": "What the plan is built on",
    "approval.never-approved": "Draft",
    "approval.approved": "Plan approved on {date}",
    "approval.changed-since-approval":
      "Draft — changed since its approval on {date}",
    "fingerprint.commit": "commit {commit}",
    "fingerprint.noCommit": "not approved yet: no commit to refer to",
    "fingerprint.specs": "specs {file}, approved on {date}",
    "fingerprint.tool": "tool {tool}",
    "settings.title": "Settings",
    "settings.language": "Language",
  },
}

/**
 * Gives a text of the page in its language, its braces replaced.
 * @typedef {(key: string, values?: Record<string, string | number>) => string} Translate
 */

/**
 * A text with its braces replaced: "Plan approuvé le {date}" and { date: "2026-11-26" }
 * give "Plan approuvé le 2026-11-26".
 * @param {string} text
 * @param {Record<string, string | number>} [values] what each name in braces becomes
 */
export const fillText = (text, values = {}) =>
  text.replace(/\{(\w+)\}/g, (inBraces, name) =>
    name in values ? String(values[name]) : inBraces,
  )

/**
 * The `translate` of a page read in one language: gives a text by its name, its braces
 * replaced, and the name itself when the dictionary lacks it. A text asked with a
 * `count` comes in the form that language uses for that count ("1 feuille", "2
 * feuilles"; "0 feuille" in French, "0 leaves" in English).
 * @param {PageLanguage} language
 * @returns {Translate}
 */
export function buildTranslate(language) {
  const texts = PAGE_TEXTS[language]
  const pluralRules = new Intl.PluralRules(language)
  return (key, values = {}) => {
    const formForTheCount =
      pluralRules.select(Number(values.count)) === "one" ? "one" : "several"
    return fillText(
      texts[key] ?? texts[`${key}.${formForTheCount}`] ?? key,
      values,
    )
  }
}
