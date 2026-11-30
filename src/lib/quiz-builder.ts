/**
 * Helpers PURS du constructeur de quiz (interface coach) : édition du contenu, préparation de l'enregistrement,
 * adresse publique, liens de partage. Aucune logique de calcul du résultat ici (voir `quiz-engine.ts`).
 */
import {
  type PublishIssue,
  QUIZ_BUILDER_STEPS,
  type QuizBuilderStep,
  quizScoreBounds,
  suggestQuizSlug,
} from "@/lib/quiz-engine";
import {
  QUIZ_MAX_ANSWER_POINTS,
  QUIZ_MAX_POINTS,
  QUIZ_MAX_SCORE,
  type QuizAnswer,
  type QuizContent,
  type QuizProfile,
  type QuizQuestion,
  type QuizScoreRange,
  type QuizScoringMode,
} from "@/server/schemas/quiz-content";

export const QUIZ_STEP_LABELS: Record<QuizBuilderStep, string> = {
  informations: "Informations",
  profils: "Profils",
  questions: "Questions",
  resultats: "Résultats",
  capture: "Capture",
  publication: "Publication",
};

/** Lecture tolérante de `?etape=` : valeur inconnue = première étape. */
export function parseBuilderStep(value: string | string[] | undefined | null): QuizBuilderStep {
  const raw = Array.isArray(value) ? value[0] : value;
  return QUIZ_BUILDER_STEPS.find((step) => step === raw) ?? "informations";
}

export function adjacentSteps(step: QuizBuilderStep): { previous?: QuizBuilderStep; next?: QuizBuilderStep } {
  const index = QUIZ_BUILDER_STEPS.indexOf(step);
  return { previous: QUIZ_BUILDER_STEPS[index - 1], next: QUIZ_BUILDER_STEPS[index + 1] };
}

/* -------------------------------------------------------------------------- */
/* Édition du contenu (immuable)                                              */
/* -------------------------------------------------------------------------- */

export function newAnswer(id: string): QuizAnswer {
  return { id, text: "", profilePoints: [], points: 0 };
}

export function newQuestion(id: string): QuizQuestion {
  return { id, text: "", answers: [] };
}

export function newProfile(id: string): QuizProfile {
  return {
    id,
    name: "",
    priority: 0,
    tagId: null,
    scoreRange: null,
    resultTitle: "",
    resultText: "",
    strengths: [],
    improvements: [],
    recommendations: [],
    ctaLabel: "",
    ctaUrl: "",
  };
}

/** Déplace l'élément d'un cran (`-1` vers le haut, `1` vers le bas) ; hors bornes : liste inchangée. */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}

/** Supprime un profil ET retire ses entrées des points de chaque réponse (spec §3). */
export function removeProfile(content: QuizContent, profileId: string): QuizContent {
  return {
    ...content,
    profiles: content.profiles.filter((profile) => profile.id !== profileId),
    questions: content.questions.map((question) => ({
      ...question,
      answers: question.answers.map((answer) =>
        answer.profilePoints.some((entry) => entry.profileId === profileId)
          ? { ...answer, profilePoints: answer.profilePoints.filter((entry) => entry.profileId !== profileId) }
          : answer,
      ),
    })),
  };
}

/** Points donnés par une réponse à un profil (0 sans entrée). */
export function answerPointsFor(answer: QuizAnswer, profileId: string): number {
  return answer.profilePoints.find((entry) => entry.profileId === profileId)?.points ?? 0;
}

/**
 * Fixe les points d'une réponse pour un profil (entier borné à 0..10). L'entrée est conservée à 0 (curseur remis à
 * zéro, admis en brouillon et sans effet) ; les autres profils et l'ordre des entrées sont inchangés.
 */
export function setAnswerPoints(answer: QuizAnswer, profileId: string, points: number): QuizAnswer {
  const value = Math.min(QUIZ_MAX_POINTS, Math.max(0, Math.round(Number.isFinite(points) ? points : 0)));
  const exists = answer.profilePoints.some((entry) => entry.profileId === profileId);
  return {
    ...answer,
    profilePoints: exists
      ? answer.profilePoints.map((entry) => (entry.profileId === profileId ? { profileId, points: value } : entry))
      : [...answer.profilePoints, { profileId, points: value }],
  };
}

/* ----- Mode de calcul « par plage de score » (ADR 006) : le jeu inactif n'est jamais touché ----- */

/** Change le mode de calcul. Ne supprime, ne copie et ne convertit rien (ADR 006 §2). */
export function setScoringMode(content: QuizContent, mode: QuizScoringMode): QuizContent {
  return { ...content, scoring: { ...content.scoring, mode } };
}

/** Affiche ou non le score à la répondante (sans effet en mode `profiles`). */
export function setShowScore(content: QuizContent, showScore: boolean): QuizContent {
  return { ...content, scoring: { ...content.scoring, showScore } };
}

/** Fixe les points au score global d'une réponse (entier borné à 0..10 ; les `profilePoints` restent intacts). */
export function setAnswerScore(answer: QuizAnswer, points: number): QuizAnswer {
  const value = Math.min(QUIZ_MAX_ANSWER_POINTS, Math.max(0, Math.round(Number.isFinite(points) ? points : 0)));
  return { ...answer, points: value };
}

/**
 * Fixe la plage d'un profil (entiers bornés à 0..300, `min > max` admis : signalé à la publication) ; `null` retire la
 * plage. Un profil inconnu laisse le contenu inchangé.
 */
export function setProfileRange(content: QuizContent, profileId: string, range: QuizScoreRange | null): QuizContent {
  const clamp = (value: number) =>
    Math.min(QUIZ_MAX_SCORE, Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));
  const scoreRange = range ? { min: clamp(range.min), max: clamp(range.max) } : null;
  return {
    ...content,
    profiles: content.profiles.map((profile) => (profile.id === profileId ? { ...profile, scoreRange } : profile)),
  };
}

/**
 * Découpe [min, max] en autant de plages contiguës, sans chevauchement, que de profils, dans l'ordre donné (le reste de
 * la division est réparti sur les premiers). S'il y a plus de profils que de scores possibles, les derniers n'ont pas
 * de plage (`null`) : deux profils ne peuvent pas se partager un score sans chevaucher.
 */
export function autoDistributeRanges(
  profileIds: readonly string[],
  min: number,
  max: number,
): { profileId: string; scoreRange: QuizScoreRange | null }[] {
  const count = Math.max(0, max - min + 1);
  const base = profileIds.length > 0 ? Math.floor(count / profileIds.length) : 0;
  const remainder = profileIds.length > 0 ? count % profileIds.length : 0;
  let start = min;
  return profileIds.map((profileId, index) => {
    const size = base + (index < remainder ? 1 : 0);
    if (size === 0) return { profileId, scoreRange: null };
    const scoreRange = { min: start, max: start + size - 1 };
    start += size;
    return { profileId, scoreRange };
  });
}

/** « Répartir automatiquement » : applique `autoDistributeRanges` aux profils sur les scores possibles du quiz. */
export function distributeProfileRanges(content: QuizContent): QuizContent {
  const { min, max } = quizScoreBounds(content);
  const distribution = new Map(
    autoDistributeRanges(
      content.profiles.map((profile) => profile.id),
      min,
      max,
    ).map((entry) => [entry.profileId, entry.scoreRange]),
  );
  return {
    ...content,
    profiles: content.profiles.map((profile) => ({ ...profile, scoreRange: distribution.get(profile.id) ?? null })),
  };
}

/** Nombre de réponses donnant au moins un point à chaque profil (un profil à 0 ne peut pas être obtenu). */
export function profileAnswerCounts(content: QuizContent): Map<string, number> {
  const counts = new Map<string, number>(content.profiles.map((profile) => [profile.id, 0]));
  for (const question of content.questions) {
    for (const answer of question.answers) {
      for (const entry of answer.profilePoints) {
        if (entry.points > 0 && counts.has(entry.profileId)) {
          counts.set(entry.profileId, (counts.get(entry.profileId) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
}

/**
 * Contenu envoyé à l'enregistrement automatique : les choix vides de « Comment nous avez-vous connu ? » (en cours de
 * saisie) sont retirés, car le contrat exige des choix non vides. Le reste est envoyé tel quel (le serveur rogne).
 */
export function sanitizeContentForSave(content: QuizContent): QuizContent {
  return {
    ...content,
    capture: {
      ...content.capture,
      heardFrom: {
        ...content.capture.heardFrom,
        options: content.capture.heardFrom.options.map((option) => option.trim()).filter((option) => option !== ""),
      },
    },
  };
}

/** Problèmes bloquants par étape (pastilles des étapes). */
export function countIssuesByStep(issues: readonly PublishIssue[]): Partial<Record<QuizBuilderStep, number>> {
  const counts: Partial<Record<QuizBuilderStep, number>> = {};
  for (const issue of issues) counts[issue.step] = (counts[issue.step] ?? 0) + 1;
  return counts;
}

/* -------------------------------------------------------------------------- */
/* Adresse publique                                                           */
/* -------------------------------------------------------------------------- */

/**
 * L'adresse suit-elle encore le titre ? Vrai si elle vaut la proposition du titre, éventuellement suffixée (`-2`…)
 * après une collision. Faux dès que la coach l'a saisie elle-même.
 */
export function slugFollowsTitle(slug: string, title: string): boolean {
  const base = suggestQuizSlug(title);
  return slug === base || new RegExp(`^${base}-\\d+$`).test(slug);
}

/** Saisie libre ramenée au format d'une adresse (minuscules, tirets), sans imposer la longueur minimale. */
export function normalizeSlugInput(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/g, "");
}

/* -------------------------------------------------------------------------- */
/* Partage                                                                    */
/* -------------------------------------------------------------------------- */

export type ShareChannel = "facebook" | "email" | "whatsapp" | "direct";

export type ShareLink = {
  channel: ShareChannel;
  label: string;
  /** Lien du quiz avec ses UTM (à copier ou à coller). */
  trackedUrl: string;
  /** Lien d'ouverture du canal (partage Facebook, brouillon d'e-mail, WhatsApp) ; absent pour le lien direct. */
  shareUrl: string | null;
};

const CHANNEL_UTM: Record<ShareChannel, { source: string; medium: string; label: string }> = {
  facebook: { source: "facebook", medium: "social", label: "Facebook" },
  email: { source: "email", medium: "email", label: "E-mail" },
  whatsapp: { source: "whatsapp", medium: "messaging", label: "WhatsApp" },
  direct: { source: "lien-direct", medium: "referral", label: "Lien direct" },
};

/** Ajoute (ou remplace) les paramètres UTM d'une adresse absolue. */
export function withUtm(url: string, utm: { source: string; medium: string; campaign: string }): string {
  const parsed = new URL(url);
  parsed.searchParams.set("utm_source", utm.source);
  parsed.searchParams.set("utm_medium", utm.medium);
  parsed.searchParams.set("utm_campaign", utm.campaign);
  return parsed.toString();
}

/** Liens de partage par canal, UTM pré-remplis (`utm_campaign` = adresse du quiz). */
export function buildShareLinks(publicUrl: string, slug: string, title: string): ShareLink[] {
  const channels: ShareChannel[] = ["facebook", "email", "whatsapp", "direct"];
  const name = title.trim() === "" ? "ce quiz" : `« ${title.trim()} »`;
  return channels.map((channel) => {
    const { source, medium, label } = CHANNEL_UTM[channel];
    const trackedUrl = withUtm(publicUrl, { source, medium, campaign: slug });
    const message = `Découvrez votre profil avec ${name} : ${trackedUrl}`;
    let shareUrl: string | null = null;
    if (channel === "facebook")
      shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(trackedUrl)}`;
    if (channel === "email") {
      shareUrl = `mailto:?subject=${encodeURIComponent(`Découvrez votre profil : ${title.trim() || "quiz"}`)}&body=${encodeURIComponent(message)}`;
    }
    if (channel === "whatsapp") shareUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    return { channel, label, trackedUrl, shareUrl };
  });
}

/* -------------------------------------------------------------------------- */
/* Affichage                                                                  */
/* -------------------------------------------------------------------------- */

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** « Enregistré à 14:05 » (heure de Paris). */
export function formatSavedAt(date: Date): string {
  return `Enregistré à ${timeFormat.format(date)}`;
}
