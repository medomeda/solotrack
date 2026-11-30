/**
 * Conventions d'interface partagées par les étapes du constructeur : cibles tactiles et identifiants d'éléments
 * (les « Corriger » de la publication y renvoient le focus).
 */
import type { PublishIssue, QuizScoreWarning } from "@/lib/quiz-engine";
import { DEFAULT_CAPTURE_TEXT, type QuizCaptureMode } from "@/server/schemas/quiz-content";

/**
 * Texte d'invitation proposé pour chaque moment de capture. Au changement de moment, il ne remplace le texte que si
 * celui-ci vaut encore l'un de ces textes (jamais un texte saisi par le coach). Aucune promesse d'envoi du résultat
 * par e-mail (PRD §2.8 point 4).
 */
export const DEFAULT_CAPTURE_TEXT_BY_MODE: Record<QuizCaptureMode, string> = {
  before_result: DEFAULT_CAPTURE_TEXT,
  after_result_required: "Laissez vos coordonnées pour débloquer la suite de votre résultat.",
  after_result_optional: "Souhaitez-vous recevoir nos conseils par e-mail ? Laissez vos coordonnées.",
};

/** Texte à appliquer quand le moment de capture change : proposé seulement si le texte actuel est un texte par défaut. */
export function captureTextForMode(currentText: string, mode: QuizCaptureMode): string {
  const isDefault = Object.values(DEFAULT_CAPTURE_TEXT_BY_MODE).includes(currentText.trim());
  return isDefault ? DEFAULT_CAPTURE_TEXT_BY_MODE[mode] : currentText;
}

/** Bouton d'icône : 44 px sur mobile (cible tactile), 32 px en bureau (design system §9). */
export const ICON_BUTTON_CLASS = "size-11 cursor-pointer sm:size-8";

/** Bouton texte discret : 44 px de haut sur mobile, 28 px en bureau. */
export const SMALL_BUTTON_CLASS = "h-11 cursor-pointer sm:h-7";

export const focusIds = {
  title: "quiz-title",
  slug: "quiz-slug",
  addProfile: "profile-add",
  profileName: (profileId: string) => `profile-name-${profileId}`,
  profilePotential: (profileId: string) => `profile-potential-${profileId}`,
  addQuestion: "question-add",
  questionText: "quiz-question-text",
  answerText: (answerId: string) => `answer-text-${answerId}`,
  answerPoints: (answerId: string) => `answer-points-${answerId}`,
  /** Points au score global d'une réponse (mode « par plage de score »). */
  answerScore: (answerId: string) => `answer-score-${answerId}`,
  /** Bloc « Score possible » de l'étape Questions. */
  scoreSummary: "score-summary",
  /** Bloc « Plages de score » de l'étape Résultats. */
  scoreRanges: "score-ranges",
  scoreRangeMin: (profileId: string) => `score-range-min-${profileId}`,
  scoreGap: (from: number) => `score-gap-${from}`,
  scoreOverlap: (from: number) => `score-overlap-${from}`,
  showScore: "quiz-show-score",
  resultText: "profile-result-text",
  resultTag: "profile-tag",
  resultCtaUrl: "profile-cta-url",
  resultCtaLabel: "profile-cta-label",
  resultLists: "profile-result-lists",
  consent: "capture-consent",
  heardFrom: "heard-from-enabled",
  extraFieldLabel: (fieldId: string) => `extra-field-label-${fieldId}`,
  extraFieldOptions: (fieldId: string) => `extra-field-options-${fieldId}`,
} as const;

/** Élément à focaliser pour corriger un problème bloquant (après le changement d'étape). */
export function focusIdForIssue(issue: PublishIssue): string | null {
  switch (issue.code) {
    case "TITLE_EMPTY":
      return focusIds.title;
    case "SLUG_INVALID":
      return focusIds.slug;
    case "NO_PROFILE":
      return focusIds.addProfile;
    case "PROFILE_NAME_EMPTY":
      return issue.profileId ? focusIds.profileName(issue.profileId) : null;
    case "NO_QUESTION":
      return focusIds.addQuestion;
    case "QUESTION_TEXT_EMPTY":
    case "TOO_FEW_ANSWERS":
      return focusIds.questionText;
    case "ANSWER_EMPTY":
      return issue.answerId ? focusIds.answerText(issue.answerId) : focusIds.questionText;
    case "ANSWER_WITHOUT_POINTS":
    case "ANSWER_UNKNOWN_PROFILE":
      return issue.answerId ? focusIds.answerPoints(issue.answerId) : focusIds.questionText;
    case "PROFILE_UNREACHABLE":
      return issue.profileId ? focusIds.profilePotential(issue.profileId) : null;
    case "SCORE_ALL_ZERO":
      return focusIds.scoreSummary;
    case "RANGE_MISSING":
    case "RANGE_INVALID":
      return issue.profileId ? focusIds.scoreRangeMin(issue.profileId) : focusIds.scoreRanges;
    case "RANGE_GAP":
      return issue.scoreFrom === undefined ? focusIds.scoreRanges : focusIds.scoreGap(issue.scoreFrom);
    case "PROFILE_RESULT_EMPTY":
      return focusIds.resultText;
    case "PROFILE_TAG_MISSING":
      return focusIds.resultTag;
    case "CTA_URL_INVALID":
      return focusIds.resultCtaUrl;
    case "CTA_LABEL_EMPTY":
      return focusIds.resultCtaLabel;
    case "RESULT_ITEM_EMPTY":
    case "CAPTURE_NOTHING_LOCKED":
      return focusIds.resultLists;
    case "CONSENT_LABEL_EMPTY":
      return focusIds.consent;
    case "HEARD_FROM_NO_OPTION":
      return focusIds.heardFrom;
    case "EXTRA_FIELD_LABEL_EMPTY":
      return issue.extraFieldId ? focusIds.extraFieldLabel(issue.extraFieldId) : null;
    case "EXTRA_FIELD_TOO_FEW_OPTIONS":
    case "EXTRA_FIELD_OPTION_INVALID":
      return issue.extraFieldId ? focusIds.extraFieldOptions(issue.extraFieldId) : null;
    default:
      return null;
  }
}

/** Élément à focaliser pour un avertissement non bloquant du mode plages (toujours à l'étape Résultats). */
export function focusIdForWarning(warning: QuizScoreWarning): string {
  return warning.code === "RANGE_OVERLAP"
    ? focusIds.scoreOverlap(warning.from)
    : focusIds.scoreRangeMin(warning.profileId);
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}
