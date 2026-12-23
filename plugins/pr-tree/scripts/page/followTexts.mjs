// @ts-check
// The texts of the Follow view and of the page's frame around the two views, in each
// language. pageTexts.mjs adds them to the page's dictionary: see there how a text is
// named, filled and counted.
// The length of this file is not complexity: it is a dictionary.

import { FOLLOW_QUEUE_TEXTS } from "./followQueueTexts.mjs"

/** @type {Record<"fr" | "en", Record<string, string>>} */
export const FOLLOW_TEXTS = {
  fr: {
    "tabs.label": "Vues",
    "tabs.plan": "Plan",
    "tabs.follow": "Suivi",
    "live.snapshot": "Instantané · relevé le {time}",
    "live.connecting": "Connexion…",
    "live.live": "En direct · relevé le {time}",
    "live.stale": "GitHub illisible · relevé le {time}",
    "live.disconnected": "Déconnecté · nouvel essai en cours",
    "live.refused":
      "Serveur redémarré : rouvre l'adresse affichée par pr-tree serve",
    "follow.loading": "Lecture de l'état…",
    "follow.hint":
      "Cliquer sur une feuille pour voir ses étapes et leurs preuves. Échap revient à la vue d'ensemble.",
    "follow.problem": "L'état ne peut pas être calculé : {problem}",
    "follow.githubError":
      "GitHub n'a pas pu être lu ({error}). Ce qui est montré des PR a été lu le {readAt} ; nouvel essai le {retryAt}.",
    "follow.githubNeverRead":
      "GitHub n'a pas pu être lu ({error}) : rien n'est connu des PR. Nouvel essai le {retryAt}.",
    "move.copy": "Copier pour la conversation",
    "move.designerDraft": "Brouillon de commentaire pour le designer",
    "move.answer.words": "Ou avec tes mots",
    "move.answers.sendAll.one": "Envoyer la réponse",
    "move.answers.sendAll.several": "Envoyer les {count} réponses",
    "move.answers.sendSome.one": "Envoyer {count} réponse sur {total}",
    "move.answers.sendSome.several": "Envoyer {count} réponses sur {total}",
    "move.answers.sent.one": "Réponse envoyée : l'orchestrateur l'applique.",
    "move.answers.sent.several":
      "{count} réponses envoyées : l'orchestrateur les applique.",
    "move.answer.sent": "Réponse envoyée : l'orchestrateur l'applique.",
    "questions.forYou.one": "{count} question pour toi",
    "questions.forYou.several": "{count} questions pour toi",
    "questions.prepared.one": "{count} répondue",
    "questions.prepared.several": "{count} répondues",
    "questions.answer.one": "Répondre",
    "questions.answer.several": "Répondre aux {count}",
    "questions.close": "Fermer",
    "questions.list": "Questions de la feuille",
    "questions.rank": "Question {rank}",
    "questions.rankOfCount": "Question {rank} sur {count}",
    "questions.mark.prepared": "réponse préparée",
    "questions.context": "Pourquoi l'agent demande",
    "questions.evidence": "Ce que l'agent te montre",
    "questions.evidence.imageOnServedPage":
      "Image visible dans la page que donne pr-tree serve",
    "questions.evidence.trials":
      "Ce qu'une option montre est un essai de l'agent sur sa branche : ce que ce choix donnerait, pas du code livré.",
    "questions.yourAnswer": "Ta réponse",
    "questions.recommended": "Recommandée par l'agent",
    "questions.words.placeholder":
      "Une autre réponse, ou une précision sur l'option choisie",
    "questions.previous": "Précédente",
    "questions.next": "Suivante",
    "move.answered":
      "{question} Ta réponse : « {answer} ». L'orchestrateur l'applique.",
    "move.changes.words": "Demander des changements sur cette feuille",
    "move.changes.send": "Demander ces changements",
    "move.changes.sent":
      "Demande envoyée : l'orchestrateur relance un agent sur cette feuille.",
    "move.changes.waiting":
      "Des changements sont demandés : l'orchestrateur relance un agent sur cette feuille.",
    "agentsAtATime.label": "Agents en même temps",
    "agentsAtATime.hint":
      "Pour tous les plans de ce dépôt. Une baisse n'arrête pas les agents au travail : ils finissent.",
    "agentsAtATime.saved":
      "Enregistré : vaut dès le prochain lancement, les agents au travail finissent.",
    "agentsAtATime.refused": "Refusé : {reason}",
    "agentsAtATime.unreachable":
      "Le serveur ne répond pas : rien n'est enregistré.",
    "summary.slots.one": "{count} agent au travail sur {total}",
    "summary.slots.several": "{count} agents au travail sur {total}",
    ...FOLLOW_QUEUE_TEXTS.fr,
    "move.wave.send": "Lancer ces feuilles",
    "move.wave.sent": "Vague envoyée : l'orchestrateur lance ces feuilles.",
    "move.wave.waiting": "Vague envoyée : l'orchestrateur lance {leaves}.",
    "summary.merged": "PR mergées : {merged} sur {leaves}",
    "summary.drift.one": "{count} écart avec le plan",
    "summary.drift.several": "{count} écarts avec le plan",
    "tree.title": "Arbre",
    "filters.title": "Affichage de l'arbre",
    "filters.waiting": "Seulement ce qui m'attend",
    "filters.unmerged": "Sans les feuilles mergées ou annulées",
    "filters.drift": "Seulement les dérives",
    "tree.leaf": "Feuille",
    "tree.pr": "PR",
    "tree.lines": "Lignes",
    "tree.steps": "Étapes",
    "tree.state": "État",
    "tree.none": "—",
    "tree.estimate": "≈ {lines}",
    "tree.integration": "{branch} → {mainBranch}",
    "tree.featureBranch": "ticket {ticket}",
    "tree.mainBranch": "branche principale",
    "tree.linesOfPr":
      "Lignes ajoutées par la PR selon GitHub, fichiers exclus compris et comptés à 1 : la branche n'a pas de commit à elle dans ce clone",
    "tree.linesWeighted": "lignes pondérées · {raw} brutes, dont {shares}",
    "tree.drift.one": "{count} écart",
    "tree.drift.several": "{count} écarts",
    "status.cancelled": "Annulée",
    "node.cancellationReason": "Annulée, selon tes mots : « {reason} »",
    "status.merged": "Mergée",
    "status.failed": "Échec : {step}",
    "status.mergeable": "Prête à merger",
    "status.ci-failed": "Relue · CI en échec",
    "status.to-review": "À relire",
    "status.question": "Question pour toi",
    "status.question.answered": "Réponse envoyée",
    "status.ready": "Relue",
    "status.running": "En cours : {step}",
    "status.running.noStep": "Agent au travail",
    "status.reported": "Rapport reçu",
    "status.launchable": "Prête à lancer",
    "status.blocked": "Besoin de {leaves}",
    "status.planned": "Planifiée",
    "integrationStatus.merged": "Mergée",
    "integrationStatus.mergeable": "Prête à merger",
    "integrationStatus.failed": "Échec",
    "integrationStatus.waiting": "En attente",
    "stepState.done": "fait",
    "stepState.running": "en cours",
    "stepState.waiting": "en attente",
    "stepState.yours": "à toi",
    "stepState.cancelled": "annulé, à relancer",
    "stepState.failed": "en échec",
    "stepState.not-applicable": "sans objet",
    "mark.title": "{label} : {state}",
    "legend.attested":
      "rond : attesté par un modèle, et non observé par un script",
    "proof.command": "Preuve par commande",
    "proof.git": "Preuve par git",
    "proof.github": "Preuve par GitHub",
    "proof.file": "Preuve par fichier",
    "proof.attested.agent": "attesté par l'agent",
    "proof.attested.orchestrator": "attesté par l'orchestrateur",
    "node.empty": "Clique sur une feuille de l'arbre pour voir ses étapes.",
    "node.showInPlan": "Voir dans le plan",
    "node.ticket": "Ticket",
    "node.pr": "PR",
    "node.noPr": "pas encore de PR",
    "node.prState.draft": "brouillon",
    "node.prState.ready": "prête",
    "node.prState.merged": "mergée",
    "node.prState.closed": "fermée sans être mergée",
    "node.prWithState": "#{number} ({state})",
    "node.branch": "Branche",
    "node.branchOnBase": "{branch} → {base}",
    "node.worktree": "Worktree",
    "node.needs": "Dépend de",
    "node.need.met": "{leaf} (là)",
    "node.need.notMet": "{leaf} (pas encore)",
    "node.launch": "Lancement",
    "node.launch.never": "pas lancée",
    "node.launch.live": "agent au travail depuis le {time}, emplacement {slot}",
    "node.launch.reported": "agent lancé le {time}, rapport reçu",
    "node.move.review": "Ouvrir #{number} sur GitHub",
    "node.move.review.hint":
      "Marque-la « prête » quand tu es satisfait : c'est ce qui la compte comme relue.",
    "node.move.merge": "Ouvrir #{number} pour la merger",
    "node.move.ci-failed": "Ouvrir #{number} pour voir sa CI en échec",
    "node.move.ci-failed.hint":
      "Elle ne peut pas être mergée telle quelle : demande des changements ci-dessous pour qu'un agent corrige sa CI.",
    "node.steps.agent": "Étapes de l'agent",
    "node.steps.after": "Après l'agent",
    "node.steps.integration": "Étapes de la branche",
    "node.drift": "Écarts avec le plan",
    "node.waitsForLeaves": "Attend les feuilles : {leaves}",
    "seen.command.failed": "en échec : {command}",
    "seen.command.stale":
      "à relancer · commits depuis le dernier passage : {count}",
    "seen.command.allSkipped":
      "aucune commande lancée : toutes sautées, ce qui n'est pas un succès",
    "seen.command.passed": "commandes réussies : {count}, en {seconds} s",
    "seen.command.skipped": "sautées : {count}",
    "seen.capturesBefore":
      "captures : {count}, prises avant le premier fichier modifié",
    "seen.code.one":
      "commits : {commits} · {count} ligne sur {target} (limite {limit})",
    "seen.code.several":
      "commits : {commits} · {count} lignes sur {target} (limite {limit})",
    "seen.code.weighted.one":
      "commits : {commits} · {count} ligne pondérée sur {target} (limite {limit}) · {raw} brutes, dont {shares}",
    "seen.code.weighted.several":
      "commits : {commits} · {count} lignes pondérées sur {target} (limite {limit}) · {raw} brutes, dont {shares}",
    "seen.code.share": "{lines} à {weight}",
    "seen.code.moved.one": "dont {count} déplacée",
    "seen.code.moved.several": "dont {count} déplacées",
    "seen.code.accepted":
      "au-dessus de la limite, accepté par toi jusqu'à {acceptedLines} lignes : « {acceptedWords} »",
    "seen.code.accepted.raw":
      "au-dessus de la limite, accepté par toi jusqu'à {acceptedLines} lignes brutes : « {acceptedWords} »",
    "seen.code.acceptanceOutgrown":
      "a dépassé les {acceptedLines} lignes que tu avais acceptées",
    "seen.code.acceptanceOutgrown.raw":
      "a dépassé les {acceptedLines} lignes brutes que tu avais acceptées",
    "seen.code.excluded": "sans {globs}",
    "seen.findings":
      "constats retenus : {kept}, un commit chacun · écartés : {skipped} · laissés en question : {questions} · commits recoupés",
    "seen.report.one": "questions pour toi : {questions} · {count} ligne",
    "seen.report.several": "questions pour toi : {questions} · {count} lignes",
    "seen.check":
      "rapport et {diffs} diffs à risque lus · écarts avec la maquette : {departures}",
    "seen.check.stale":
      "des commits sont arrivés sur la PR depuis : à vérifier de nouveau",
    "seen.pr": "#{number} {state}, vers {base}",
    "seen.pr.reviews":
      "auto-relectures : {selfReviews} · fils résolus : {resolved}, ouverts : {open}",
    "seen.pr.mustTarget": "elle doit viser {bases}",
    "seen.pr.notOpenedAsDraft": "elle n'a pas été ouverte en brouillon",
    "seen.pr.notSelfReviewed": "son auteur ne l'a pas relue",
    "seen.or": " ou ",
    "seen.capturesPr": "images dans la description : {count}",
    "seen.capturesPr.noRegressionProof":
      "la preuve de non-régression demandée par le plan n'est pas dans le rapport",
    "seen.capturesPr.regressionProof":
      "paires avant / après : {pairs}, pixels différents : {pixels}, selon l'agent",
    "seen.ci.none": "aucun check sur le dernier commit de la PR",
    "seen.ci.failed": "en échec : {checks}",
    "seen.ci.cancelled": "annulés : {checks}",
    "seen.ci.cancelledOnly":
      "annulés : {checks} (rien n'a échoué : à relancer)",
    "seen.ci.running": "en cours : {checks}",
    "seen.ci.passed": "réussis : {passed}, sautés : {skipped}",
    "seen.review.pushedAfterReview":
      "un push est arrivé après qu'elle a été marquée prête : repasse-la en brouillon, puis marque-la prête une fois relue",
    "seen.review.pushedAfterReview.label":
      "un push est arrivé après la pose de l'étiquette « {label} » : retire-la, puis remets-la une fois relue",
    "seen.review.reviewed": "marquée prête le {time}",
    "seen.review.reviewed.label": "étiquette « {label} » posée le {time}",
    "seen.review.labelled": "étiquette « {label} » posée",
    "seen.review.mergedWithoutReview": "mergée sans avoir été marquée prête",
    "seen.review.mergedWithoutReview.label":
      "mergée sans l'étiquette « {label} »",
    "seen.review.noLabel": "la PR n'a pas l'étiquette « {label} »",
    "seen.review.pushesUnknown":
      "les pushes qui ont suivi n'ont pas pu être lus",
    "seen.review.draft": "la PR est en brouillon",
    "seen.review.openedReady":
      "la PR a été ouverte prête, ce qui n'est pas une relecture : repasse-la en brouillon",
    "seen.review.yours":
      "l'agent a rendu son rapport : relis-la sur GitHub, puis marque-la prête",
    "seen.review.yours.label":
      "l'agent a rendu son rapport : relis-la sur GitHub, puis pose l'étiquette « {label} »",
    "seen.merged.done": "mergée le {time}",
    "seen.merged.yours": "peut être mergée maintenant",
    "seen.merged.waitsForLeaves": "attend les feuilles {leaves}",
    "seen.merged.waitsForNewBase":
      "sa PR vise encore la branche de la feuille sur laquelle elle est empilée",
    "seen.merged.notYet": "pas mergée",
    "seen.leavesMerged": "{merged} / {total}",
    "seen.integrationPr.mustTarget": "elle doit viser {mainBranch}",
    "drift.file-outside-plan":
      "fichiers que le plan ne donne à aucune feuille : {paths}",
    "drift.file-of-another-leaf": "fichiers d'une autre feuille : {paths}",
    "drift.fileOfLeaf": "{path} (feuille {leaf})",
    "drift.over-estimate":
      "{lines} lignes, plus de 1,5 fois les {estimate} estimées par le plan",
    "drift.over-target":
      "{lines} lignes, au-dessus de la cible de {target} et sous la limite de {limit} · raison de l'agent : {reason}",
    "drift.over-target.noReason":
      "{lines} lignes, au-dessus de la cible de {target} et sous la limite de {limit} · l'agent n'a pas donné de raison",
    "drift.over-limit": "{lines} lignes, au-dessus de la limite de {limit}",
    "drift.over-limit.accepted":
      "{lines} lignes, au-dessus de la limite de {limit} · accepté par toi jusqu'à {acceptedLines} lignes : « {acceptedWords} »",
    "drift.over-limit.accepted.raw":
      "{lines} lignes, au-dessus de la limite de {limit} · accepté par toi jusqu'à {acceptedLines} lignes brutes : « {acceptedWords} »",
    "drift.wrong-base": "sa PR vise {base} ; elle doit viser {bases}",
    "drift.not-a-draft": "sa PR a été ouverte prête, pas en brouillon",
    "drift.step-out-of-order":
      "« {laterStep} » est faite alors qu'une étape précédente ne l'est pas : {skippedSteps}",
    "drift.commit-format.pattern":
      "sujets de commit qui ne suivent pas {pattern} : {subjects}",
    "drift.commit-format.trailers":
      "commits avec une mention interdite ({trailers}) : {subjects}",
    "drift.changed-after-ready":
      "un push est arrivé sur sa PR après ta relecture",
    "drift.plan-changed":
      "sa fiche dans le plan a changé depuis l'approbation : {fields}",
    "drift.plan-changed.newLeaf":
      "le plan n'avait pas cette feuille quand il a été approuvé",
    "drift.stack-too-deep":
      "sa PR vise {base}, la branche de la feuille {leaf}, elle-même empilée",
  },
  en: {
    "tabs.label": "Views",
    "tabs.plan": "Plan",
    "tabs.follow": "Follow",
    "live.snapshot": "Snapshot · read {time}",
    "live.connecting": "Connecting…",
    "live.live": "Live · read {time}",
    "live.stale": "GitHub unreadable · read {time}",
    "live.disconnected": "Disconnected · trying again",
    "live.refused":
      "Server started again: open the address pr-tree serve printed",
    "follow.loading": "Reading the state…",
    "follow.hint":
      "Click a leaf to see its steps and their proofs. Escape goes back to the overview.",
    "follow.problem": "The state cannot be computed: {problem}",
    "follow.githubError":
      "GitHub could not be read ({error}). What is shown of the PRs was read {readAt}; next try {retryAt}.",
    "follow.githubNeverRead":
      "GitHub could not be read ({error}): nothing is known of the PRs. Next try {retryAt}.",
    "move.copy": "Copy for the conversation",
    "move.designerDraft": "Draft of a comment for the designer",
    "move.answer.words": "Or in your own words",
    "move.answers.sendAll.one": "Send the answer",
    "move.answers.sendAll.several": "Send the {count} answers",
    "move.answers.sendSome.one": "Send {count} answer of {total}",
    "move.answers.sendSome.several": "Send {count} answers of {total}",
    "move.answers.sent.one": "Answer sent: the orchestrator applies it.",
    "move.answers.sent.several":
      "{count} answers sent: the orchestrator applies them.",
    "move.answer.sent": "Answer sent: the orchestrator applies it.",
    "questions.forYou.one": "{count} question for you",
    "questions.forYou.several": "{count} questions for you",
    "questions.prepared.one": "{count} answered",
    "questions.prepared.several": "{count} answered",
    "questions.answer.one": "Answer",
    "questions.answer.several": "Answer the {count}",
    "questions.close": "Close",
    "questions.list": "Questions of the leaf",
    "questions.rank": "Question {rank}",
    "questions.rankOfCount": "Question {rank} of {count}",
    "questions.mark.prepared": "answer prepared",
    "questions.context": "Why the agent asks",
    "questions.evidence": "What the agent shows you",
    "questions.evidence.imageOnServedPage":
      "Image shown in the page pr-tree serve gives",
    "questions.evidence.trials":
      "What an option shows is a trial of the agent on its branch: what that choice would give, not delivered code.",
    "questions.yourAnswer": "Your answer",
    "questions.recommended": "Recommended by the agent",
    "questions.words.placeholder":
      "Another answer, or a detail on the option picked",
    "questions.previous": "Previous",
    "questions.next": "Next",
    "move.answered":
      "{question} Your answer: « {answer} ». The orchestrator applies it.",
    "move.changes.words": "Ask for changes on this leaf",
    "move.changes.send": "Ask for these changes",
    "move.changes.sent":
      "Request sent: the orchestrator launches an agent on this leaf again.",
    "move.changes.waiting":
      "Changes are requested: the orchestrator launches an agent on this leaf again.",
    "agentsAtATime.label": "Agents at the same time",
    "agentsAtATime.hint":
      "For every plan of this clone. A lower number stops no agent at work: they finish.",
    "agentsAtATime.saved":
      "Saved: it holds from the next launch on, and the agents at work finish.",
    "agentsAtATime.refused": "Refused: {reason}",
    "agentsAtATime.unreachable":
      "The server does not answer: nothing is saved.",
    "summary.slots.one": "{count} of {total} agents at work",
    "summary.slots.several": "{count} of {total} agents at work",
    ...FOLLOW_QUEUE_TEXTS.en,
    "move.wave.send": "Launch these leaves",
    "move.wave.sent": "Wave sent: the orchestrator launches these leaves.",
    "move.wave.waiting": "Wave sent: the orchestrator launches {leaves}.",
    "summary.merged": "Merged PRs: {merged} of {leaves}",
    "summary.drift.one": "{count} drift from the plan",
    "summary.drift.several": "{count} drifts from the plan",
    "tree.title": "Tree",
    "filters.title": "Display of the tree",
    "filters.waiting": "Only what waits for me",
    "filters.unmerged": "Without merged or cancelled leaves",
    "filters.drift": "Drift only",
    "tree.leaf": "Leaf",
    "tree.pr": "PR",
    "tree.lines": "Lines",
    "tree.steps": "Steps",
    "tree.state": "State",
    "tree.none": "—",
    "tree.estimate": "≈ {lines}",
    "tree.integration": "{branch} → {mainBranch}",
    "tree.featureBranch": "ticket {ticket}",
    "tree.mainBranch": "main branch",
    "tree.linesOfPr":
      "Lines the PR adds according to GitHub, excluded files included and counted 1: the branch has no commit of its own in this clone",
    "tree.linesWeighted": "weighted lines · {raw} raw, of which {shares}",
    "tree.drift.one": "{count} drift",
    "tree.drift.several": "{count} drifts",
    "status.cancelled": "Cancelled",
    "node.cancellationReason": "Cancelled, in your words: « {reason} »",
    "status.merged": "Merged",
    "status.failed": "Failed: {step}",
    "status.mergeable": "Ready to merge",
    "status.ci-failed": "Reviewed · CI failed",
    "status.to-review": "To review",
    "status.question": "Question for you",
    "status.question.answered": "Answer sent",
    "status.ready": "Reviewed",
    "status.running": "Running: {step}",
    "status.running.noStep": "Agent at work",
    "status.reported": "Report received",
    "status.launchable": "Ready to launch",
    "status.blocked": "Needs {leaves}",
    "status.planned": "Planned",
    "integrationStatus.merged": "Merged",
    "integrationStatus.mergeable": "Ready to merge",
    "integrationStatus.failed": "Failed",
    "integrationStatus.waiting": "Waiting",
    "stepState.done": "done",
    "stepState.running": "running",
    "stepState.waiting": "waiting",
    "stepState.yours": "yours",
    "stepState.cancelled": "cancelled, to run again",
    "stepState.failed": "failed",
    "stepState.not-applicable": "not applicable",
    "mark.title": "{label}: {state}",
    "legend.attested": "round: attested by a model, not observed by a script",
    "proof.command": "Proof by command",
    "proof.git": "Proof by git",
    "proof.github": "Proof by GitHub",
    "proof.file": "Proof by file",
    "proof.attested.agent": "attested by the agent",
    "proof.attested.orchestrator": "attested by the orchestrator",
    "node.empty": "Click a leaf of the tree to see its steps.",
    "node.showInPlan": "Show in the plan",
    "node.ticket": "Ticket",
    "node.pr": "PR",
    "node.noPr": "no PR yet",
    "node.prState.draft": "draft",
    "node.prState.ready": "ready",
    "node.prState.merged": "merged",
    "node.prState.closed": "closed without being merged",
    "node.prWithState": "#{number} ({state})",
    "node.branch": "Branch",
    "node.branchOnBase": "{branch} → {base}",
    "node.worktree": "Worktree",
    "node.needs": "Needs",
    "node.need.met": "{leaf} (there)",
    "node.need.notMet": "{leaf} (not yet)",
    "node.launch": "Launch",
    "node.launch.never": "not launched",
    "node.launch.live": "agent at work since {time}, slot {slot}",
    "node.launch.reported": "agent started {time}, reported",
    "node.move.review": "Open #{number} on GitHub",
    "node.move.review.hint":
      "Mark it “ready for review” when you are satisfied: that is what counts it as reviewed.",
    "node.move.merge": "Open #{number} to merge it",
    "node.move.ci-failed": "Open #{number} to see its failed CI",
    "node.move.ci-failed.hint":
      "It cannot be merged as it is: ask for changes below, so that an agent fixes its CI.",
    "node.steps.agent": "Steps of the agent",
    "node.steps.after": "After the agent",
    "node.steps.integration": "Steps of the branch",
    "node.drift": "Drift from the plan",
    "node.waitsForLeaves": "Waits for the leaves: {leaves}",
    "seen.command.failed": "failed: {command}",
    "seen.command.stale": "to run again · commits since the last run: {count}",
    "seen.command.allSkipped":
      "no command ran: every one was skipped, which is not a pass",
    "seen.command.passed": "commands passed: {count}, in {seconds} s",
    "seen.command.skipped": "skipped: {count}",
    "seen.capturesBefore":
      "captures: {count}, taken before the first changed file",
    "seen.code.one":
      "commits: {commits} · {count} line of {target} (limit {limit})",
    "seen.code.several":
      "commits: {commits} · {count} lines of {target} (limit {limit})",
    "seen.code.weighted.one":
      "commits: {commits} · {count} weighted line of {target} (limit {limit}) · {raw} raw, of which {shares}",
    "seen.code.weighted.several":
      "commits: {commits} · {count} weighted lines of {target} (limit {limit}) · {raw} raw, of which {shares}",
    "seen.code.share": "{lines} at weight {weight}",
    "seen.code.moved.one": "of which {count} moved",
    "seen.code.moved.several": "of which {count} moved",
    "seen.code.accepted":
      "over the limit, accepted by you up to {acceptedLines} lines: “{acceptedWords}”",
    "seen.code.accepted.raw":
      "over the limit, accepted by you up to {acceptedLines} raw lines: “{acceptedWords}”",
    "seen.code.acceptanceOutgrown":
      "grown past the {acceptedLines} lines you accepted",
    "seen.code.acceptanceOutgrown.raw":
      "grown past the {acceptedLines} raw lines you accepted",
    "seen.code.excluded": "without {globs}",
    "seen.findings":
      "findings kept: {kept}, one commit each · skipped: {skipped} · left as a question: {questions} · commits cross-checked",
    "seen.report.one": "questions for you: {questions} · {count} line",
    "seen.report.several": "questions for you: {questions} · {count} lines",
    "seen.check":
      "report and {diffs} risky diffs read · departures from the design: {departures}",
    "seen.check.stale": "commits reached the PR since: to check again",
    "seen.pr": "#{number} {state}, into {base}",
    "seen.pr.reviews":
      "self-reviews: {selfReviews} · threads resolved: {resolved}, open: {open}",
    "seen.pr.mustTarget": "it must target {bases}",
    "seen.pr.notOpenedAsDraft": "it was not opened as a draft",
    "seen.pr.notSelfReviewed": "its author has not reviewed it",
    "seen.or": " or ",
    "seen.capturesPr": "images in the description: {count}",
    "seen.capturesPr.noRegressionProof":
      "the regression proof the plan asks for is not in the report",
    "seen.capturesPr.regressionProof":
      "before / after pairs: {pairs}, differing pixels: {pixels}, as the agent says",
    "seen.ci.none": "no check on the PR's last commit",
    "seen.ci.failed": "failed: {checks}",
    "seen.ci.cancelled": "cancelled: {checks}",
    "seen.ci.cancelledOnly":
      "cancelled: {checks} (nothing failed: to run again)",
    "seen.ci.running": "running: {checks}",
    "seen.ci.passed": "passed: {passed}, skipped: {skipped}",
    "seen.review.pushedAfterReview":
      "a push came after it was marked ready: make it a draft, then mark it ready once reviewed",
    "seen.review.pushedAfterReview.label":
      "a push came after the label “{label}” was put on: take it off, then put it on again once reviewed",
    "seen.review.reviewed": "marked ready {time}",
    "seen.review.reviewed.label": "labelled “{label}” {time}",
    "seen.review.labelled": "labelled “{label}”",
    "seen.review.mergedWithoutReview":
      "merged without having been marked ready",
    "seen.review.mergedWithoutReview.label":
      "merged without the label “{label}”",
    "seen.review.noLabel": "the PR has no label “{label}”",
    "seen.review.pushesUnknown": "the pushes that followed could not be read",
    "seen.review.draft": "the PR is a draft",
    "seen.review.openedReady":
      "the PR was opened ready, which is no review: make it a draft",
    "seen.review.yours":
      "the agent reported: review it on GitHub, then mark it ready",
    "seen.review.yours.label":
      "the agent reported: review it on GitHub, then put the label “{label}” on it",
    "seen.merged.done": "merged {time}",
    "seen.merged.yours": "can be merged now",
    "seen.merged.waitsForLeaves": "waits for the leaves {leaves}",
    "seen.merged.waitsForNewBase":
      "its PR still targets the branch of the leaf it is stacked on",
    "seen.merged.notYet": "not merged",
    "seen.leavesMerged": "{merged} / {total}",
    "seen.integrationPr.mustTarget": "it must target {mainBranch}",
    "drift.file-outside-plan": "files the plan gives to no leaf: {paths}",
    "drift.file-of-another-leaf": "files of another leaf: {paths}",
    "drift.fileOfLeaf": "{path} (leaf {leaf})",
    "drift.over-estimate":
      "{lines} lines, over 1.5 times the {estimate} the plan estimated",
    "drift.over-target":
      "{lines} lines, over the target of {target} and under the limit of {limit} · the agent's reason: {reason}",
    "drift.over-target.noReason":
      "{lines} lines, over the target of {target} and under the limit of {limit} · the agent gave no reason",
    "drift.over-limit": "{lines} lines, over the limit of {limit}",
    "drift.over-limit.accepted":
      "{lines} lines, over the limit of {limit} · accepted by you up to {acceptedLines} lines: “{acceptedWords}”",
    "drift.over-limit.accepted.raw":
      "{lines} lines, over the limit of {limit} · accepted by you up to {acceptedLines} raw lines: “{acceptedWords}”",
    "drift.wrong-base": "its PR targets {base}; it must target {bases}",
    "drift.not-a-draft": "its PR was opened ready, not as a draft",
    "drift.step-out-of-order":
      "“{laterStep}” is done while an earlier step is not: {skippedSteps}",
    "drift.commit-format.pattern":
      "commit subjects that do not match {pattern}: {subjects}",
    "drift.commit-format.trailers":
      "commits with a forbidden trailer ({trailers}): {subjects}",
    "drift.changed-after-ready": "a push reached its PR after your review",
    "drift.plan-changed":
      "its entry in the plan changed since the approval: {fields}",
    "drift.plan-changed.newLeaf":
      "the plan did not have this leaf when it was approved",
    "drift.stack-too-deep":
      "its PR targets {base}, the branch of the leaf {leaf}, which is itself stacked",
  },
}
