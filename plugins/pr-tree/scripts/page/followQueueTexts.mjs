// @ts-check
// The texts of the section « À toi » of the Follow view, in each language: the developer's
// queue and the open pull requests that are not their move. followTexts.mjs adds them to
// the Follow view's texts.
// The length of this file is not complexity: it is a dictionary.

/** @type {Record<"fr" | "en", Record<string, string>>} */
export const FOLLOW_QUEUE_TEXTS = {
  fr: {
    "queue.tag.decide": "Décider",
    "queue.tag.approve": "Approuver",
    "queue.tag.pick-wave": "Choisir la vague",
    "queue.approve":
      "Le plan n'enfreint aucune règle : à approuver dans la vue Plan.",
    "queue.wave.slots.one": "{count} emplacement libre",
    "queue.wave.slots.several": "{count} emplacements libres",
    "queue.title": "À toi ({count})",
    "queue.tag.merge": "Merger",
    "queue.tag.review": "Relire",
    "queue.questions.one": "{count} question",
    "queue.questions.several": "{count} questions",
    "queue.tag.ci-failed": "CI en échec",
    "queue.ciFailed":
      "sa CI a échoué sur son dernier commit : elle ne peut pas être mergée telle quelle, demande des changements",
    "queue.context": "#{number}",
    "queue.lines.one": "{count} ligne",
    "queue.lines.several": "{count} lignes",
    "queue.quick": "rapide",
    "queue.blocks.one": "bloque {count} feuille",
    "queue.blocks.several": "bloque {count} feuilles",
    "queue.waitsFor.tag.agent-at-work": "Agent au travail",
    "queue.waitsFor.tag.review-comment-answer": "Commentaire en attente",
    "queue.waitsFor.tag.follow-up-launch": "Changements demandés",
    "queue.waitsFor.tag.orchestrator-check": "Vérification en attente",
    "queue.waitsFor.tag.answer-apply": "Réponse envoyée",
    "queue.waitsFor.tag.ci-failed": "CI en échec",
    "queue.waitsFor.tag.ci-running": "CI en cours",
    "queue.waitsFor.tag.ci-rerun": "CI à relancer",
    "queue.waitsFor.tag.leaf-merge": "Attend un merge",
    "queue.waitsFor.tag.retarget": "À recibler",
    "queue.waitsFor.agent-at-work": "un agent y travaille",
    "queue.waitsFor.review-comment-answer":
      "ton commentaire de revue attend une réponse",
    "queue.waitsFor.follow-up-launch":
      "les changements que tu as demandés attendent le lancement d'un agent",
    "queue.waitsFor.orchestrator-check":
      "ses derniers commits attendent la vérification de l'orchestrateur",
    "queue.waitsFor.answer-apply":
      "ta réponse attend que l'orchestrateur l'applique",
    "queue.waitsFor.ci-failed": "sa CI a échoué sur son dernier commit",
    "queue.waitsFor.ci-running": "sa CI tourne",
    "queue.waitsFor.ci-rerun":
      "sa CI a été annulée : l'orchestrateur la relance",
    "queue.waitsFor.leaf-merge": "attend le merge de {leaves}",
    "queue.waitsFor.retarget":
      "elle vise encore la branche de la feuille mergée : l'orchestrateur la recible",
    "queue.stepsNotDone": "étapes non faites : {steps}",
    "queue.waitsSince": "{waitsFor} depuis le {time}",
    "queue.empty": "Rien ne t'attend.",
    "queue.empty.agents.one": "Rien ne t'attend. {count} agent travaille.",
    "queue.empty.agents.several":
      "Rien ne t'attend. {count} agents travaillent.",
    "queue.empty.allMerged": "Tout est mergé.",
  },
  en: {
    "queue.tag.decide": "Decide",
    "queue.tag.approve": "Approve",
    "queue.tag.pick-wave": "Pick the wave",
    "queue.approve": "The plan breaks no rule: approve it in the Plan view.",
    "queue.wave.slots.one": "{count} free slot",
    "queue.wave.slots.several": "{count} free slots",
    "queue.title": "Yours ({count})",
    "queue.tag.merge": "Merge",
    "queue.tag.review": "Review",
    "queue.questions.one": "{count} question",
    "queue.questions.several": "{count} questions",
    "queue.tag.ci-failed": "CI failed",
    "queue.ciFailed":
      "its CI failed on its last commit: it cannot be merged as it is, ask for changes",
    "queue.context": "#{number}",
    "queue.lines.one": "{count} line",
    "queue.lines.several": "{count} lines",
    "queue.quick": "quick",
    "queue.blocks.one": "holds {count} leaf",
    "queue.blocks.several": "holds {count} leaves",
    "queue.waitsFor.tag.agent-at-work": "Agent at work",
    "queue.waitsFor.tag.review-comment-answer": "Comment waiting",
    "queue.waitsFor.tag.follow-up-launch": "Changes requested",
    "queue.waitsFor.tag.orchestrator-check": "Check waiting",
    "queue.waitsFor.tag.answer-apply": "Answer sent",
    "queue.waitsFor.tag.ci-failed": "CI failed",
    "queue.waitsFor.tag.ci-running": "CI running",
    "queue.waitsFor.tag.ci-rerun": "CI to run again",
    "queue.waitsFor.tag.leaf-merge": "Waits for a merge",
    "queue.waitsFor.tag.retarget": "To retarget",
    "queue.waitsFor.agent-at-work": "an agent is at work on it",
    "queue.waitsFor.review-comment-answer":
      "your review comment waits for an answer",
    "queue.waitsFor.follow-up-launch":
      "the changes you asked for wait for an agent to be launched",
    "queue.waitsFor.orchestrator-check":
      "its last commits wait for the orchestrator's check",
    "queue.waitsFor.answer-apply":
      "your answer waits for the orchestrator to apply it",
    "queue.waitsFor.ci-failed": "its CI failed on its last commit",
    "queue.waitsFor.ci-running": "its CI is running",
    "queue.waitsFor.ci-rerun":
      "its CI was cancelled: the orchestrator runs it again",
    "queue.waitsFor.leaf-merge": "waits for {leaves} to be merged",
    "queue.waitsFor.retarget":
      "it still targets the branch of the merged leaf: the orchestrator retargets it",
    "queue.stepsNotDone": "steps not done: {steps}",
    "queue.waitsSince": "{waitsFor} since {time}",
    "queue.empty": "Nothing waits for you.",
    "queue.empty.agents.one":
      "Nothing waits for you. {count} agent is at work.",
    "queue.empty.agents.several":
      "Nothing waits for you. {count} agents are at work.",
    "queue.empty.allMerged": "Everything is merged.",
  },
}
