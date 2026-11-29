/**
 * Moteur du quiz (spec Phase 2 §4-§5) : fonctions PURES, sans accès à la base, partagées entre le serveur
 * (calcul officiel du résultat, contrôles de publication) et l'interface (aperçu, liste des problèmes).
 * Le navigateur n'envoie que des identifiants de réponses : aucun score ni profil n'est jamais accepté.
 */
import { QUIZ_SLUG_MAX_LENGTH, QUIZ_SLUG_MIN_LENGTH, QUIZ_SLUG_REGEX } from "@/db/constants";
import type { QuizCapture, QuizContent, QuizProfile } from "@/server/schemas/quiz-content";

/* -------------------------------------------------------------------------- */
/* Calcul du résultat                                                         */
/* -------------------------------------------------------------------------- */

export type QuizAnswerChoice = { questionId: string; answerId: string };

export type ComputeResultError = "MISSING" | "UNKNOWN" | "DUPLICATE" | "NO_PROFILE";

export type ComputeResultOutcome =
  | { ok: true; profileId: string; answers: QuizAnswerChoice[] }
  | { ok: false; error: ComputeResultError };

/**
 * Profil majoritaire : chaque réponse compte 1 pour son profil ; maximum de réponses, puis priorité la plus haute,
 * puis plus petit index (premier défini). Déterministe. Un profil jamais choisi compte 0. `null` sans profil.
 */
export function pickProfile(
  profiles: readonly Pick<QuizProfile, "id" | "priority">[],
  counts: ReadonlyMap<string, number>,
): string | null {
  let best: { id: string; count: number; priority: number } | null = null;
  for (const profile of profiles) {
    const count = counts.get(profile.id) ?? 0;
    // Égalité stricte sur les deux critères : le premier défini (déjà retenu) est conservé
    if (best === null || count > best.count || (count === best.count && profile.priority > best.priority)) {
      best = { id: profile.id, count, priority: profile.priority };
    }
  }
  return best?.id ?? null;
}

/**
 * Valide les identifiants de réponses contre le contenu puis calcule le profil.
 * Chaque identifiant doit appartenir à une question du contenu ; exactement une réponse par question ;
 * toutes les questions répondues ; aucun doublon.
 */
export function computeResult(content: QuizContent, answerIds: readonly string[]): ComputeResultOutcome {
  const answerIndex = new Map<string, { questionId: string; profileId: string | null }>();
  for (const question of content.questions) {
    for (const answer of question.answers) {
      answerIndex.set(answer.id, { questionId: question.id, profileId: answer.profileId });
    }
  }

  const chosenByQuestion = new Map<string, string>();
  const seen = new Set<string>();
  for (const answerId of answerIds) {
    if (seen.has(answerId)) return { ok: false, error: "DUPLICATE" };
    seen.add(answerId);
    const entry = answerIndex.get(answerId);
    if (!entry) return { ok: false, error: "UNKNOWN" };
    if (chosenByQuestion.has(entry.questionId)) return { ok: false, error: "DUPLICATE" };
    chosenByQuestion.set(entry.questionId, answerId);
  }
  if (content.questions.length === 0 || chosenByQuestion.size !== content.questions.length) {
    return { ok: false, error: "MISSING" };
  }

  const knownProfiles = new Set(content.profiles.map((profile) => profile.id));
  const counts = new Map<string, number>();
  const answers: QuizAnswerChoice[] = [];
  for (const question of content.questions) {
    const answerId = chosenByQuestion.get(question.id) as string;
    answers.push({ questionId: question.id, answerId });
    const profileId = answerIndex.get(answerId)?.profileId;
    if (profileId && knownProfiles.has(profileId)) counts.set(profileId, (counts.get(profileId) ?? 0) + 1);
  }

  const profileId = pickProfile(content.profiles, counts);
  if (!profileId) return { ok: false, error: "NO_PROFILE" };
  return { ok: true, profileId, answers };
}

/** Questions et réponses telles qu'affichées (libellés copiés), pour l'Activité `quiz_completed`. */
export function buildAnswerSnapshot(
  content: QuizContent,
  answers: readonly QuizAnswerChoice[],
): { question: string; answer: string }[] {
  const questions = new Map(content.questions.map((question) => [question.id, question]));
  return answers.map(({ questionId, answerId }) => {
    const question = questions.get(questionId);
    const answer = question?.answers.find((candidate) => candidate.id === answerId);
    return { question: question?.text ?? "", answer: answer?.text ?? "" };
  });
}

/* -------------------------------------------------------------------------- */
/* Vues publiques                                                             */
/* -------------------------------------------------------------------------- */

/** Contenu public : SANS profils, ni `profileId` des réponses, ni `tagId` (le résultat n'est pas prévisible). */
export type PublicQuizContent = {
  introduction: string;
  questions: { id: string; text: string; answers: { id: string; text: string }[] }[];
  capture: QuizCapture;
};

export function toPublicContent(content: QuizContent): PublicQuizContent {
  return {
    introduction: content.introduction,
    questions: content.questions.map((question) => ({
      id: question.id,
      text: question.text,
      answers: question.answers.map((answer) => ({ id: answer.id, text: answer.text })),
    })),
    capture: {
      text: content.capture.text,
      consentLabel: content.capture.consentLabel,
      heardFrom: {
        enabled: content.capture.heardFrom.enabled,
        options: [...content.capture.heardFrom.options],
        allowOther: content.capture.heardFrom.allowOther,
      },
    },
  };
}

/** Page de résultat (principe 70/30) : titre, texte, appel à l'action. Aucune autre donnée. */
export type QuizResultView = { title: string; text: string; ctaLabel: string | null; ctaUrl: string | null };

export function buildResultView(profile: QuizProfile): QuizResultView {
  const hasCta = profile.ctaUrl !== "" && isHttpUrl(profile.ctaUrl);
  return {
    title: profile.resultTitle || profile.name,
    text: profile.resultText,
    ctaLabel: hasCta ? profile.ctaLabel || null : null,
    ctaUrl: hasCta ? profile.ctaUrl : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Contrôles avant publication                                                */
/* -------------------------------------------------------------------------- */

/** Étapes du constructeur (identifiants stables, libellés traduits par l'interface). */
export const QUIZ_BUILDER_STEPS = ["informations", "questions", "resultats", "capture", "publication"] as const;
export type QuizBuilderStep = (typeof QUIZ_BUILDER_STEPS)[number];

export type PublishIssueCode =
  | "TITLE_EMPTY"
  | "SLUG_INVALID"
  | "NO_QUESTION"
  | "QUESTION_TEXT_EMPTY"
  | "TOO_FEW_ANSWERS"
  | "ANSWER_EMPTY"
  | "ANSWER_WITHOUT_PROFILE"
  | "NO_PROFILE"
  | "PROFILE_NAME_EMPTY"
  | "PROFILE_RESULT_EMPTY"
  | "PROFILE_UNREACHABLE"
  | "PROFILE_TAG_MISSING"
  | "CTA_URL_INVALID"
  | "CTA_LABEL_EMPTY"
  | "CONSENT_LABEL_EMPTY"
  | "HEARD_FROM_NO_OPTION";

export type PublishIssue = {
  step: Exclude<QuizBuilderStep, "publication">;
  code: PublishIssueCode;
  /** Message en français, prêt à afficher. */
  message: string;
  /** Élément concerné, pour que l'interface y renvoie. */
  questionId?: string;
  answerId?: string;
  profileId?: string;
};

/** `http://` ou `https://` seulement, vérifié avec `new URL` (jamais `javascript:` ni `data:`). */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidQuizSlug(slug: string): boolean {
  return (
    slug.length >= QUIZ_SLUG_MIN_LENGTH && slug.length <= QUIZ_SLUG_MAX_LENGTH && new RegExp(QUIZ_SLUG_REGEX).test(slug)
  );
}

const label = (value: string, fallback: string) => (value.trim() === "" ? fallback : `« ${value.trim()} »`);

/**
 * Contrôles bloquants (PRD §2.4, spec §5), chacun rattaché à son étape. Liste vide = publiable.
 * `tagIds` : Étiquettes existant réellement dans le workspace (relues en base par l'appelant).
 */
export function validateForPublish({
  title,
  slug,
  content,
  tagIds,
}: {
  title: string;
  slug?: string;
  content: QuizContent;
  tagIds: ReadonlySet<string>;
}): PublishIssue[] {
  const issues: PublishIssue[] = [];

  // Informations
  if (title.trim() === "") {
    issues.push({ step: "informations", code: "TITLE_EMPTY", message: "Donnez un titre au quiz." });
  }
  if (slug !== undefined && !isValidQuizSlug(slug)) {
    issues.push({ step: "informations", code: "SLUG_INVALID", message: "L'adresse publique n'est pas valide." });
  }

  // Questions
  const profileIds = new Set(content.profiles.map((profile) => profile.id));
  if (content.questions.length === 0) {
    issues.push({ step: "questions", code: "NO_QUESTION", message: "Ajoutez au moins une question." });
  }
  content.questions.forEach((question, index) => {
    const name = `Question ${index + 1}`;
    if (question.text.trim() === "") {
      issues.push({
        step: "questions",
        code: "QUESTION_TEXT_EMPTY",
        message: `${name} : saisissez le texte de la question.`,
        questionId: question.id,
      });
    }
    if (question.answers.length < 2) {
      issues.push({
        step: "questions",
        code: "TOO_FEW_ANSWERS",
        message: `${name} : proposez au moins deux réponses.`,
        questionId: question.id,
      });
    }
    question.answers.forEach((answer, answerIndex) => {
      if (answer.text.trim() === "") {
        issues.push({
          step: "questions",
          code: "ANSWER_EMPTY",
          message: `${name}, réponse ${answerIndex + 1} : saisissez le texte de la réponse.`,
          questionId: question.id,
          answerId: answer.id,
        });
      }
      if (answer.profileId === null || !profileIds.has(answer.profileId)) {
        issues.push({
          step: "questions",
          code: "ANSWER_WITHOUT_PROFILE",
          message: `${name}, réponse ${answerIndex + 1} : rattachez la réponse à un profil.`,
          questionId: question.id,
          answerId: answer.id,
        });
      }
    });
  });

  // Résultats
  if (content.profiles.length === 0) {
    issues.push({ step: "resultats", code: "NO_PROFILE", message: "Ajoutez au moins un profil." });
  }
  const reachable = new Set(content.questions.flatMap((question) => question.answers.map((a) => a.profileId)));
  content.profiles.forEach((profile, index) => {
    const name = `Profil ${label(profile.name, String(index + 1))}`;
    const at = { step: "resultats" as const, profileId: profile.id };
    if (profile.name.trim() === "") {
      issues.push({ ...at, code: "PROFILE_NAME_EMPTY", message: `Profil ${index + 1} : donnez-lui un nom.` });
    }
    if (profile.resultText.trim() === "") {
      issues.push({ ...at, code: "PROFILE_RESULT_EMPTY", message: `${name} : rédigez le texte du résultat.` });
    }
    if (!reachable.has(profile.id)) {
      issues.push({
        ...at,
        code: "PROFILE_UNREACHABLE",
        message: `${name} : aucune réponse ne permet de l'obtenir.`,
      });
    }
    if (profile.tagId === null || !tagIds.has(profile.tagId)) {
      issues.push({ ...at, code: "PROFILE_TAG_MISSING", message: `${name} : choisissez une Étiquette.` });
    }
    if (profile.ctaUrl !== "" && !isHttpUrl(profile.ctaUrl)) {
      issues.push({
        ...at,
        code: "CTA_URL_INVALID",
        message: `${name} : le lien de l'appel à l'action doit commencer par http:// ou https://.`,
      });
    }
    if (profile.ctaUrl !== "" && profile.ctaLabel.trim() === "") {
      issues.push({
        ...at,
        code: "CTA_LABEL_EMPTY",
        message: `${name} : saisissez le texte du bouton de l'appel à l'action.`,
      });
    }
  });

  // Capture
  if (content.capture.consentLabel.trim() === "") {
    issues.push({ step: "capture", code: "CONSENT_LABEL_EMPTY", message: "Saisissez le libellé du consentement." });
  }
  if (content.capture.heardFrom.enabled && content.capture.heardFrom.options.length === 0) {
    issues.push({
      step: "capture",
      code: "HEARD_FROM_NO_OPTION",
      message: "« Comment nous avez-vous connu ? » : proposez au moins un choix.",
    });
  }

  return issues;
}

/* -------------------------------------------------------------------------- */
/* Adresse publique                                                           */
/* -------------------------------------------------------------------------- */

/** Slug proposé depuis le titre (sans accents, minuscules, tirets simples, 3 à 80 caractères). */
export function suggestQuizSlug(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, QUIZ_SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
  return base.length >= QUIZ_SLUG_MIN_LENGTH ? base : "quiz";
}

/** Variante suffixée (`-2`, `-3`…) en restant dans la longueur maximale. */
export function withSlugSuffix(base: string, n: number): string {
  if (n <= 1) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, QUIZ_SLUG_MAX_LENGTH - suffix.length).replace(/-+$/g, "")}${suffix}`;
}
