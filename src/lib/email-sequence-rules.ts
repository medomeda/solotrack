/**
 * Règles pures des Séquences (ADR 009 §7-§8), importables côté client (liste des problèmes, dialogue d'activation) et
 * côté serveur (arbitre à l'activation) : mêmes messages des deux côtés, comme `launchIssues` / `draftIssues`.
 * Vocabulaire : une Séquence contient des « e-mails » séparés par des « attentes » ; le mot « étape » est interdit.
 */
import type { EmailSequenceStatus, EmailSequenceTriggerType } from "@/db/constants";
import { EMAIL_SEQUENCE_STEPS_MAX, EMAIL_SEQUENCES_MAX } from "@/db/constants";
import { placeholderIssues } from "@/lib/email-placeholders";
import { findForbiddenTokens } from "@/lib/email-variables";
import { parseStoredEmailContent } from "@/server/schemas/email-content";

/** Champ concerné : l'interface en déduit où envoyer l'utilisateur (« Corriger »). */
export type SequenceIssueField =
  | "name"
  | "trigger"
  | "steps"
  | "subject"
  | "previewText"
  | "content"
  | "links"
  | "sender"
  | "domain"
  | "limit"
  | "quiz_consent"
  | "quiz_unpublished"
  | "same_trigger";

export type SequenceIssue = {
  field: SequenceIssueField;
  message: string;
  /** E-mail concerné (problème de contenu), sinon `null`. */
  stepId: string | null;
};

export type ActivationInput = {
  sequence: {
    name: string;
    triggerType: EmailSequenceTriggerType | null;
  };
  /** E-mails NON supprimés, dans l'ordre. `content` : valeur stockée (relue par `parseStoredEmailContent`). */
  steps: ReadonlyArray<{ id: string; subject: string; previewText: string | null; content: unknown }>;
  senderComplete: boolean;
  /** L'Étiquette ou le quiz du déclencheur existe dans le workspace. */
  triggerExists: boolean;
  /** Le texte de consentement des quiz concernés a été confirmé (sinon avertissement). */
  quizConsentReviewed: boolean;
  /** Quiz déclencheur publié (sans objet pour une Étiquette : `true`). */
  triggerQuizPublished?: boolean;
  /** Nombre d'AUTRES Séquences actives ayant le même déclencheur. */
  sameTriggerActiveCount?: number;
  /** Domaine d'envoi configuré (toujours vrai en mode simulé). */
  domainConfigured?: boolean;
  limits?: { sequenceCount: number };
};

export type ActivationIssues = { blocking: SequenceIssue[]; warnings: SequenceIssue[] };

/** Problèmes d'un e-mail de Séquence (préfixés « E-mail N : »), mêmes contrôles qu'un lancement de Campagne. */
export function stepIssues(
  step: { id: string; subject: string; previewText: string | null; content: unknown },
  index: number,
): SequenceIssue[] {
  const prefix = `E-mail ${index + 1} : `;
  const issues: SequenceIssue[] = [];
  const push = (field: SequenceIssueField, message: string) =>
    issues.push({ field, message: `${prefix}${message}`, stepId: step.id });

  if (!step.subject.trim()) push("subject", "l'objet est vide.");
  else if (findForbiddenTokens(step.subject).length > 0) {
    push("subject", "seule la variable prénom est autorisée dans l'objet.");
  }
  const content = parseStoredEmailContent(step.content);
  if (!content) push("content", "le contenu est invalide : vérifiez les blocs et les liens (http ou https seulement).");
  else if (content.blocks.length === 0) push("content", "ajoutez au moins un bloc de contenu.");
  for (const issue of placeholderIssues({ subject: step.subject, previewText: step.previewText, content })) {
    push(issue.zone, lowerFirst(issue.message));
  }
  return issues;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Contrôles avant activation (ADR 009 §8). Bloquants : nom, déclencheur choisi et existant, au moins un e-mail, contenu
 * de chaque e-mail (objet, variable, blocs, liens, emplacements à remplacer), Expéditeur, domaine, limites.
 * Avertissements : texte de consentement des quiz non confirmé, quiz non publié, même déclencheur qu'une autre Séquence.
 */
export function activationIssues(input: ActivationInput): ActivationIssues {
  const blocking: SequenceIssue[] = [];
  const warnings: SequenceIssue[] = [];
  const block = (field: SequenceIssueField, message: string) => blocking.push({ field, message, stepId: null });
  const warn = (field: SequenceIssueField, message: string) => warnings.push({ field, message, stepId: null });

  if (!input.sequence.name.trim()) block("name", "Donnez un nom à la Séquence.");
  if (input.sequence.triggerType === null) block("trigger", "Choisissez le déclencheur de la Séquence.");
  else if (!input.triggerExists) {
    block(
      "trigger",
      input.sequence.triggerType === "tag_added"
        ? "L'Étiquette du déclencheur a été supprimée : choisissez-en une autre."
        : "Le quiz du déclencheur a été supprimé : choisissez-en un autre.",
    );
  }
  if (input.steps.length === 0) block("steps", "Ajoutez au moins un e-mail.");
  if (input.steps.length > EMAIL_SEQUENCE_STEPS_MAX) {
    block("limit", `Une Séquence contient au plus ${EMAIL_SEQUENCE_STEPS_MAX} e-mails.`);
  }
  input.steps.forEach((step, index) => {
    blocking.push(...stepIssues(step, index));
  });
  if (!input.senderComplete)
    block("sender", "L'Expéditeur est incomplet : renseignez-le dans Paramètres > Expéditeur.");
  if (input.domainConfigured === false) block("domain", "Le domaine d'envoi n'est pas configuré.");
  if (input.limits && input.limits.sequenceCount > EMAIL_SEQUENCES_MAX) {
    block("limit", `Un espace contient au plus ${EMAIL_SEQUENCES_MAX} Séquences.`);
  }

  if (!input.quizConsentReviewed) {
    warn(
      "quiz_consent",
      "Le texte de consentement de vos quiz n'a pas été confirmé : les répondantes resteront « consentement inconnu » et sortiront de la Séquence au premier e-mail.",
    );
  }
  if (input.sequence.triggerType === "quiz_completed" && input.triggerExists && input.triggerQuizPublished === false) {
    warn("quiz_unpublished", "Le quiz du déclencheur n'est pas publié : personne ne pourra le terminer.");
  }
  if ((input.sameTriggerActiveCount ?? 0) > 0) {
    warn(
      "same_trigger",
      "Une autre Séquence active a le même déclencheur : un même contact recevra les deux suites d'e-mails.",
    );
  }
  return { blocking, warnings };
}

/** Modifiable (contenu, e-mails, déclencheur, heure) : en brouillon ou en pause seulement (sous-lot 3.1a). */
export function isSequenceEditable(status: EmailSequenceStatus | string): boolean {
  return status === "draft" || status === "paused";
}

/** « Immédiatement », « Attendre 1 jour, envoi à 9 h », « Attendre 2 jours, envoi à 9 h ». */
export function describeDelay(delayDays: number, sendHour: number): string {
  if (delayDays <= 0) return "Immédiatement";
  return `Attendre ${delayDays} jour${delayDays > 1 ? "s" : ""}, envoi à ${sendHour} h`;
}
