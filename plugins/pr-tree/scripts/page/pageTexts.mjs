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
    "plan.hint":
      "Cliquer sur une feuille pour lire ce qu'elle doit faire et son brief. Échap revient à la vue d'ensemble.",
    "banner.changed-since-approval":
      "Le plan a changé depuis son approbation : aucun nouvel agent ne peut être lancé tant que tu ne l'as pas approuvé de nouveau.",
    "breakdown.title": "Découpage",
    "breakdown.leaf": "Feuille",
    "breakdown.owns": "Fichier",
    "breakdown.needs": "Dépend de",
    "breakdown.lines": "Lignes",
    "breakdown.wave": "Vague",
    "breakdown.state": "État",
    "breakdown.checked": "Vérifiée",
    "breakdown.moreFiles": "+{count}",
    "breakdown.stackedOn": "empilée sur {leaf}",
    "breakdown.writtenByOrchestrator": "écrite par l'orchestrateur",
    "breakdown.noNeed": "—",
    "target.sub-task-with-several-leaves":
      "Branche de la sous-tâche {ticket}, qui a plusieurs feuilles",
    "target.story-branch":
      "Branche de la story : chaque sous-tâche n'a qu'une feuille",
    "target.main": "Vers la branche principale",
    "leafState.ready": "Prête",
    "leafState.to-decide": "À décider",
    "review.checked": "Feuille vérifiée : {leaf}",
    "review.notYet.problem": "Une règle est enfreinte : à corriger d'abord",
    "review.notYet.to-decide": "À décider d'abord",
    "review.notYet.corrected":
      "Corrigée : à vérifier une fois le plan rendu de nouveau",
    "review.count": "{reviewedCount} / {totalCount} vérifiées",
    "review.next": "Suivante à vérifier →",
    "panel.noLeaf":
      "Aucune feuille choisie : cliquer sur une ligne du découpage.",
    "panel.problems": "Règles enfreintes",
    "panel.warnings": "À regarder",
    "panel.question": "Question",
    "panel.fields": "Ce que fait la feuille",
    "panel.field.ticket": "Ticket",
    "panel.field.kind": "Nature",
    "panel.field.package": "Package",
    "panel.field.lane": "Couloir",
    "panel.field.branch": "Branche cible",
    "panel.field.needs": "Dépend de",
    "panel.field.tests": "Tests attendus",
    "panel.field.doneWhen": "Terminée quand",
    "panel.field.owns": "Fichiers",
    "panel.owns.create": "{path} (à créer)",
    "panel.owns.modify": "{path} (à modifier)",
    "panel.none": "aucun",
    "panel.brief": "Brief de l'agent",
    "panel.brief.specific": "Propre à cette feuille",
    "panel.brief.specificParts":
      "où travailler, fichiers à elle et fichiers interdits, source à copier, choix déjà décidés, section des specs",
    "panel.brief.fixed": "Texte fixe, le même pour toutes",
    "panel.brief.fixedParts":
      "ordre des étapes et leurs commandes, non-régression, autorisation, ce qui reste interdit, format du rapport",
    "panel.brief.read": "Lire tout le brief",
    "panel.brief.close": "Fermer",
    "panel.brief.notWritten": "Le brief n'est pas encore écrit.",
    "panel.correction": "Correction",
    "panel.correction.placeholder": "Ce qu'il faut changer à cette feuille",
    "panel.developerDecision": "Décidé par le développeur",
    "kind.contract": "contrat",
    "kind.logic": "logique",
    "kind.ui": "écran",
    "checks.title": "Ce que le script a vérifié",
    "checks.group.leaves": "Chaque feuille",
    "checks.group.files": "Fichiers",
    "checks.group.order": "Ordre et vagues",
    "checks.group.settings": "Réglages, outil et questions",
    "checks.group.locks": "Ce qu'un modèle ne peut pas changer",
    "checks.held.one": "{count} règle tenue",
    "checks.held.several": "{count} règles tenues",
    "checks.broken.one": "{count} règle enfreinte : {rules}",
    "checks.broken.several": "{count} règles enfreintes : {rules}",
    "checks.planProblems": "Règles enfreintes par le plan",
    "decisions.title": "Décisions du développeur",
    "planSettings.title": "Réglages du plan",
    "planSettings.frozen":
      "Tes préférences par défaut. Figés à l'approbation : les changer ensuite refait du plan un brouillon.",
    "planSettings.tool": "Outil",
    "planSettings.agentsPerWave": "Agents par vague",
    "planSettings.lineTarget": "Cible de lignes",
    "planSettings.lineLimit": "Plafond de lignes",
    "planSettings.handover": "Remise",
    "planSettings.handover.draft-pr": "PR brouillon par feuille",
    "planSettings.authorization": "Autorisation",
    "planSettings.authorization.pending": "donnée à l'approbation",
    "planSettings.authorization.given": "donnée le {date}",
    "planCorrection.title": "Correction du plan entier",
    "planCorrection.placeholder": "Ce qu'il faut changer au plan",
    "corrections.count.one": "{count} correction à coller dans la conversation",
    "corrections.count.several":
      "{count} corrections à coller dans la conversation",
    "corrections.none":
      "Aucune correction : choisir une feuille pour la corriger, ou répondre à une question.",
    "corrections.copy": "Copier les corrections",
    "corrections.copied": "Copié",
    "corrections.reset": "Tout effacer",
    "corrections.remove": "Retirer cette correction",
    "correction.leaf": "Feuille {leaf} : {words}",
    "correction.plan": "Plan : {words}",
    "correction.answer": "Question {question} : {option}",
    "correction.setting": "{setting} : {value}",
    "approve.button": "Approuver le plan",
    "approve.notOffered.problems":
      "Le plan enfreint des règles : il ne peut pas être approuvé.",
    "approve.notOffered.corrections":
      "Des corrections attendent : les envoyer d'abord.",
    "approve.done": "Le plan est approuvé.",
    "approve.dialog.title": "Approuver le plan",
    "approve.sentence":
      "Pour ce plan seulement, j'autorise les agents à commiter, pousser et ouvrir des PR brouillon pour ses feuilles. Rien d'autre : pas de merge, pas de modification de Jira, pas de commentaire Figma.",
    "approve.confirm": "Copier mon approbation",
    "approve.cancel": "Annuler",
    "approve.paste":
      "Colle ce texte dans la conversation : c'est ton message qui approuve, pas cette page.",
    "rule.L1.short": "Nom en double ou mal formé",
    "rule.L1.sentence":
      "Les identifiants des feuilles sont uniques, faits de nombres et de points. Les slugs sont uniques, en mots minuscules joints par des tirets.",
    "rule.L2.short": "But, package ou ticket",
    "rule.L2.sentence":
      "Chaque feuille a un but en une phrase, un package des réglages et un ticket de la story.",
    "rule.L3.short": "Au-dessus de la cible",
    "rule.L3.sentence":
      "L'estimation d'une feuille ne dépasse pas la cible de lignes du plan : au-delà, la feuille est coupée.",
    "rule.L4.short": "Specs manquantes",
    "rule.L4.sentence":
      "Une feuille avec écran nomme un fichier de specs approuvé parmi les sources du plan, et les sections qu'elle réalise.",
    "rule.L5.short": "Aucun test attendu",
    "rule.L5.sentence":
      "Une feuille attend au moins un test, sauf une feuille de contrat.",
    "rule.L6.short": "Commande d'essai",
    "rule.L6.sentence":
      "Une commande d'essai n'emploie que les emplacements permis aux commandes des réglages.",
    "rule.O1.short": "Trop grande pour l'orchestrateur",
    "rule.O1.sentence":
      "Seule une feuille estimée sous le seuil du plan est écrite par l'orchestrateur.",
    "rule.F1.short": "Fichier créé deux fois",
    "rule.F1.sentence":
      "Aucun chemin n'est créé par deux feuilles, ni cité deux fois par une feuille.",
    "rule.F2.short": "Fichier partagé",
    "rule.F2.sentence":
      "Aucun chemin n'appartient à deux feuilles de la même vague, ni à deux feuilles qui ne dépendent pas l'une de l'autre.",
    "rule.F3.short": "Fichier absent ou déjà là",
    "rule.F3.sentence":
      "Un chemin modifié existe, ou est créé par une feuille dont celle-ci dépend. Un chemin créé n'existe pas.",
    "rule.N1.short": "Dépendance inconnue ou en boucle",
    "rule.N1.sentence":
      "Les dépendances nomment des feuilles du plan et ne forment pas de boucle.",
    "rule.N2.short": "Contrat d'abord",
    "rule.N2.sentence":
      "Quand le plan a des feuilles de contrat, toute autre feuille dépend de l'une d'elles, et une feuille de contrat est seule dans sa vague.",
    "rule.N3.short": "Vague trop tôt",
    "rule.N3.sentence":
      "La vague d'une feuille vient après celle de chaque feuille dont elle dépend ; une vague de plus quand cette feuille est sur une autre branche de fonctionnalité.",
    "rule.S1.short": "Empilement",
    "rule.S1.sentence":
      "Une feuille s'empile sur une seule feuille dont elle dépend, de la même branche cible, qui n'est pas elle-même empilée.",
    "rule.W1.short": "Vague trop pleine",
    "rule.W1.sentence":
      "Une vague a au plus autant de feuilles écrites par un agent que d'agents par vague.",
    "rule.X1.short": "Ressource exclusive",
    "rule.X1.sentence":
      "Une feuille n'emploie que des ressources exclusives des réglages, et deux feuilles d'une vague n'emploient pas la même.",
    "rule.P1.short": "Réglages du plan",
    "rule.P1.sentence":
      "La cible de lignes du plan ne dépasse pas son plafond, et il permet au moins un agent à la fois.",
    "rule.T1.short": "Outil",
    "rule.T1.sentence":
      "L'outil du plan est l'un de ceux des réglages, et nomme chaque étape qu'un outil nomme à sa façon, sauf si le dépôt donne un prompt pour l'étape.",
    "rule.Q1.short": "Question sans réponse",
    "rule.Q1.sentence":
      "Aucune question du plan n'attend la réponse du développeur.",
    "rule.K1.short": "Décision du développeur modifiée",
    "rule.K1.sentence":
      "Une feuille décidée par le développeur reste comme il l'a décidée, jusqu'à une nouvelle correction de sa part.",
    "rule.K2.short": "Feuille lancée modifiée",
    "rule.K2.sentence":
      "Une feuille lancée garde son identifiant, son slug, son ticket, ses fichiers, ses dépendances, sa nature et son package : le reste à faire va dans une nouvelle feuille.",
    "rule.small-leaf.sentence":
      "Feuille très petite : elle peut rejoindre une autre feuille.",
    "rule.lane-with-one-leaf.sentence": "Ce couloir n'a qu'une feuille.",
    "rule.modify-outside-package.sentence":
      "Elle modifie un fichier hors de son package.",
    "problem.about": "{sentence} ({subject})",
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
    "plan.hint":
      "Click a leaf to read what it has to do and its brief. Escape goes back to the whole plan.",
    "banner.changed-since-approval":
      "The plan changed since its approval: no new agent can be launched until you approve it again.",
    "breakdown.title": "Breakdown",
    "breakdown.leaf": "Leaf",
    "breakdown.owns": "File",
    "breakdown.needs": "Needs",
    "breakdown.lines": "Lines",
    "breakdown.wave": "Wave",
    "breakdown.state": "State",
    "breakdown.checked": "Checked",
    "breakdown.moreFiles": "+{count}",
    "breakdown.stackedOn": "stacked on {leaf}",
    "breakdown.writtenByOrchestrator": "written by the orchestrator",
    "breakdown.noNeed": "—",
    "target.sub-task-with-several-leaves":
      "Branch of the sub-task {ticket}, which has several leaves",
    "target.story-branch": "Story branch: every sub-task has a single leaf",
    "target.main": "To the main branch",
    "leafState.ready": "Ready",
    "leafState.to-decide": "To decide",
    "review.checked": "Leaf checked: {leaf}",
    "review.notYet.problem": "A rule is broken: to correct first",
    "review.notYet.to-decide": "To decide first",
    "review.notYet.corrected":
      "Corrected: to check once the plan is rendered again",
    "review.count": "{reviewedCount} / {totalCount} checked",
    "review.next": "Next to check →",
    "panel.noLeaf": "No leaf picked: click a row of the breakdown.",
    "panel.problems": "Broken rules",
    "panel.warnings": "Worth a look",
    "panel.question": "Question",
    "panel.fields": "What the leaf does",
    "panel.field.ticket": "Ticket",
    "panel.field.kind": "Kind",
    "panel.field.package": "Package",
    "panel.field.lane": "Lane",
    "panel.field.branch": "Target branch",
    "panel.field.needs": "Needs",
    "panel.field.tests": "Tests expected",
    "panel.field.doneWhen": "Done when",
    "panel.field.owns": "Files",
    "panel.owns.create": "{path} (to create)",
    "panel.owns.modify": "{path} (to modify)",
    "panel.none": "none",
    "panel.brief": "Agent brief",
    "panel.brief.specific": "Specific to this leaf",
    "panel.brief.specificParts":
      "where to work, the files it owns and those it must not touch, the source to copy, the choices already made, the specs section",
    "panel.brief.fixed": "Fixed text, the same for all",
    "panel.brief.fixedParts":
      "the order of the steps and their commands, no regression, the authorization, what stays forbidden, the report format",
    "panel.brief.read": "Read the whole brief",
    "panel.brief.close": "Close",
    "panel.brief.notWritten": "The brief is not written yet.",
    "panel.correction": "Correction",
    "panel.correction.placeholder": "What to change in this leaf",
    "panel.developerDecision": "Decided by the developer",
    "kind.contract": "contract",
    "kind.logic": "logic",
    "kind.ui": "screen",
    "checks.title": "What the script checked",
    "checks.group.leaves": "Each leaf",
    "checks.group.files": "Files",
    "checks.group.order": "Order and waves",
    "checks.group.settings": "Settings, tool and questions",
    "checks.group.locks": "What a model may not change",
    "checks.held.one": "{count} rule held",
    "checks.held.several": "{count} rules held",
    "checks.broken.one": "{count} rule broken: {rules}",
    "checks.broken.several": "{count} rules broken: {rules}",
    "checks.planProblems": "Rules the plan breaks",
    "decisions.title": "Decisions of the developer",
    "planSettings.title": "Settings of the plan",
    "planSettings.frozen":
      "Your default preferences. Frozen at approval: changing them afterwards makes the plan a draft again.",
    "planSettings.tool": "Tool",
    "planSettings.agentsPerWave": "Agents per wave",
    "planSettings.lineTarget": "Line target",
    "planSettings.lineLimit": "Line limit",
    "planSettings.handover": "Hand-over",
    "planSettings.handover.draft-pr": "a draft PR per leaf",
    "planSettings.authorization": "Authorization",
    "planSettings.authorization.pending": "given at approval",
    "planSettings.authorization.given": "given on {date}",
    "planCorrection.title": "Correction of the whole plan",
    "planCorrection.placeholder": "What to change in the plan",
    "corrections.count.one": "{count} correction to paste in the conversation",
    "corrections.count.several":
      "{count} corrections to paste in the conversation",
    "corrections.none":
      "No correction: pick a leaf to correct it, or answer a question.",
    "corrections.copy": "Copy the corrections",
    "corrections.copied": "Copied",
    "corrections.reset": "Clear all",
    "corrections.remove": "Remove this correction",
    "correction.leaf": "Leaf {leaf}: {words}",
    "correction.plan": "Plan: {words}",
    "correction.answer": "Question {question}: {option}",
    "correction.setting": "{setting}: {value}",
    "approve.button": "Approve the plan",
    "approve.notOffered.problems":
      "The plan breaks rules: it cannot be approved.",
    "approve.notOffered.corrections":
      "Corrections are waiting: send them first.",
    "approve.done": "The plan is approved.",
    "approve.dialog.title": "Approve the plan",
    "approve.sentence":
      "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves. Nothing else: no merge, no edit of Jira, no Figma comment.",
    "approve.confirm": "Copy my approval",
    "approve.cancel": "Cancel",
    "approve.paste":
      "Paste this text in the conversation: your message is what approves, not this page.",
    "rule.L1.short": "Name used twice or ill-formed",
    "rule.L1.sentence":
      "Leaf ids are unique, made of numbers and dots (4.2). Slugs are unique, made of lowercase words joined by hyphens.",
    "rule.L2.short": "Purpose, package or ticket",
    "rule.L2.sentence":
      "Each leaf has a purpose of one sentence, a package of the settings and a ticket of the story.",
    "rule.L3.short": "Over the target",
    "rule.L3.sentence":
      "A leaf's estimate is not over the plan's line target: over it, the leaf is split.",
    "rule.L4.short": "Specs missing",
    "rule.L4.sentence":
      "A ui leaf names an approved specs file of the plan's sources, and the sections of it that it implements.",
    "rule.L5.short": "No test expected",
    "rule.L5.sentence":
      "A leaf expects at least one test, except a contract leaf.",
    "rule.L6.short": "Smoke command",
    "rule.L6.sentence":
      "A smoke command uses only the placeholders the settings' commands may use.",
    "rule.O1.short": "Too big for the orchestrator",
    "rule.O1.sentence":
      "Only a leaf estimated under the plan's orchestratorLeafUnder is written by the orchestrator.",
    "rule.F1.short": "File created twice",
    "rule.F1.sentence":
      "No path is created by two leaves, nor listed twice by one leaf.",
    "rule.F2.short": "File shared",
    "rule.F2.sentence":
      "No path is owned by two leaves of the same wave, nor by two leaves that do not need one another.",
    "rule.F3.short": "File missing or already there",
    "rule.F3.sentence":
      "A modified path exists, or is created by a leaf the leaf needs. A created path does not exist.",
    "rule.N1.short": "Need unknown or in a loop",
    "rule.N1.sentence": "Needs name leaves of the plan and form no cycle.",
    "rule.N2.short": "Contract first",
    "rule.N2.sentence":
      "When the plan has contract leaves, every other leaf needs one of them, directly or not, and a contract leaf is alone in its wave.",
    "rule.N3.short": "Wave too early",
    "rule.N3.sentence":
      "A leaf's wave is after the wave of each leaf it needs; when the needed leaf is on another feature branch, one more wave after the last leaf of that branch.",
    "rule.S1.short": "Stacking",
    "rule.S1.sentence":
      "A leaf may be stacked on one leaf it needs, of the same target branch, which is not stacked itself.",
    "rule.W1.short": "Wave too full",
    "rule.W1.sentence":
      "A wave has at most agentsPerWave leaves written by an agent.",
    "rule.X1.short": "Exclusive resource",
    "rule.X1.sentence":
      "A leaf uses only exclusive resources of the settings, and no two leaves of a wave use the same one.",
    "rule.P1.short": "Settings of the plan",
    "rule.P1.sentence":
      "The plan's line target is not over its line limit, and it allows at least one agent at a time.",
    "rule.T1.short": "Tool",
    "rule.T1.sentence":
      "The plan's tool is one of the settings, and names each step a tool names its own way, unless the repo gives a prompt for the step.",
    "rule.Q1.short": "Question without an answer",
    "rule.Q1.sentence":
      "No question of the plan waits for the developer's answer.",
    "rule.K1.short": "Developer's decision changed",
    "rule.K1.sentence":
      "A leaf the developer decided stays as they decided it, until a new correction of theirs.",
    "rule.K2.short": "Launched leaf changed",
    "rule.K2.sentence":
      "A launched leaf keeps its id, slug, ticket, files, needs, kind and package: what is left to do goes to a new leaf.",
    "rule.small-leaf.sentence":
      "A very small leaf: it may be merged with another leaf.",
    "rule.lane-with-one-leaf.sentence": "This lane has a single leaf.",
    "rule.modify-outside-package.sentence":
      "It modifies a file outside its package.",
    "problem.about": "{sentence} ({subject})",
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
