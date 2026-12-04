import type { SequenceIssue } from "@/lib/email-sequence-rules";

/** Identifiants des zones du parcours visées par les liens « Corriger ». */
export const SEQUENCE_ANCHORS = {
  name: "sequence-rename",
  trigger: "sequence-trigger",
  addEmail: "sequence-add-email",
} as const;

/** Où « Corriger » envoie : un élément de la page (`anchor`), une autre page (`href`), ou nulle part. */
export type IssueTarget = { kind: "anchor"; id: string } | { kind: "href"; href: string } | null;

/** Cible d'un problème d'activation : champ de l'éditeur d'un e-mail, zone du parcours ou page de réglage. */
export function issueTarget(issue: SequenceIssue, sequenceId: string, triggerQuizId: string | null): IssueTarget {
  if (issue.stepId) {
    return { kind: "href", href: `/emails/sequences/${sequenceId}/e-mails/${issue.stepId}?champ=${issue.field}` };
  }
  switch (issue.field) {
    case "name":
      return { kind: "anchor", id: SEQUENCE_ANCHORS.name };
    case "trigger":
    case "same_trigger":
      return { kind: "anchor", id: SEQUENCE_ANCHORS.trigger };
    case "steps":
      return { kind: "anchor", id: SEQUENCE_ANCHORS.addEmail };
    case "sender":
    case "quiz_consent":
      return { kind: "href", href: "/parametres/expediteur" };
    case "quiz_unpublished":
      return triggerQuizId ? { kind: "href", href: `/lead-magnets/quiz/${triggerQuizId}` } : null;
    default:
      return null;
  }
}

/** Fait défiler jusqu'à un élément de la page et lui donne le focus (après la fermeture d'un dialogue). */
export function focusAnchor(id: string) {
  requestAnimationFrame(() => {
    const element = document.getElementById(id);
    if (!element) return;
    element.scrollIntoView({ block: "center" });
    element.focus();
  });
}
