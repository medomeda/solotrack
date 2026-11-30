/**
 * Moteur du quiz (spec Phase 2 §4-§5, révisée le 2026-11-29, ADR 005 §2-§3) : fonctions PURES, sans accès à la base,
 * partagées entre le serveur (calcul officiel du résultat, contrôles de publication, contrôle des coordonnées) et
 * l'interface (aperçu, liste des problèmes, potentiel des profils, formulaire de capture).
 * Le navigateur n'envoie que des identifiants de réponses : aucun score ni profil n'est jamais accepté.
 */
import { QUIZ_SLUG_MAX_LENGTH, QUIZ_SLUG_MIN_LENGTH, QUIZ_SLUG_REGEX } from "@/db/constants";
import { emailSchema, phoneSchema } from "@/server/schemas/contacts";
import {
  QUIZ_EXTRA_FIELD_VALUE_MAX_LENGTH,
  type QuizCapture,
  type QuizCaptureMode,
  type QuizContent,
  type QuizExtraField,
  type QuizFieldMode,
  type QuizProfile,
  type QuizScoreRange,
} from "@/server/schemas/quiz-content";

/* -------------------------------------------------------------------------- */
/* Calcul du résultat                                                         */
/* -------------------------------------------------------------------------- */

export type QuizAnswerChoice = { questionId: string; answerId: string };

/** Points obtenus par profil (tous les profils du contenu, 0 pour un profil sans point). */
export type QuizProfileScores = Record<string, number>;

export type ComputeResultError = "MISSING" | "UNKNOWN" | "DUPLICATE" | "NO_PROFILE";

export type ComputeResultOutcome =
  | {
      ok: true;
      profileId: string;
      answers: QuizAnswerChoice[];
      scores: QuizProfileScores;
      /** Score global (somme des `points` des réponses) : `null` en mode `profiles` (ADR 006 §4). */
      totalScore: number | null;
      /** Score maximal possible (`quizScoreBounds(...).max`) : `null` en mode `profiles`. */
      maxScore: number | null;
    }
  | { ok: false; error: ComputeResultError };

/** Score minimal et maximal possibles (ADR 006 §3) : somme, par question, du plus petit / plus grand `points`. */
export function quizScoreBounds(content: Pick<QuizContent, "questions">): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const question of content.questions) {
    if (question.answers.length === 0) continue;
    const points = question.answers.map((answer) => answer.points);
    min += Math.min(...points);
    max += Math.max(...points);
  }
  return { min, max };
}

/** Profil dont la plage contient le score ; départage : priorité la plus haute, puis plus petit index. */
export function pickProfileByRange(
  profiles: readonly Pick<QuizProfile, "id" | "priority" | "scoreRange">[],
  totalScore: number,
): string | null {
  let best: { id: string; priority: number } | null = null;
  for (const profile of profiles) {
    const range = profile.scoreRange;
    if (!range || totalScore < range.min || totalScore > range.max) continue;
    // Priorité strictement supérieure seulement : à égalité, le premier défini (déjà retenu) l'emporte
    if (best === null || profile.priority > best.priority) best = { id: profile.id, priority: profile.priority };
  }
  return best?.id ?? null;
}

/**
 * Profil gagnant : plus haut total de points, puis priorité la plus haute, puis plus petit index (premier défini).
 * Déterministe. Un profil absent de `scores` compte 0. `null` sans profil.
 */
export function pickProfile(
  profiles: readonly Pick<QuizProfile, "id" | "priority">[],
  scores: Readonly<QuizProfileScores>,
): string | null {
  let best: { id: string; points: number; priority: number } | null = null;
  for (const profile of profiles) {
    const points = scores[profile.id] ?? 0;
    // Égalité stricte sur les deux critères : le premier défini (déjà retenu) est conservé
    if (best === null || points > best.points || (points === best.points && profile.priority > best.priority)) {
      best = { id: profile.id, points, priority: profile.priority };
    }
  }
  return best?.id ?? null;
}

/**
 * Valide les identifiants de réponses contre le contenu puis calcule le profil.
 * Chaque identifiant doit appartenir à une question du contenu ; exactement une réponse par question ;
 * toutes les questions répondues ; aucun doublon. Score d'un profil = somme des points que lui donnent les réponses
 * choisies (entrées vers un profil inconnu ignorées).
 */
export function computeResult(content: QuizContent, answerIds: readonly string[]): ComputeResultOutcome {
  const answerIndex = new Map<
    string,
    {
      questionId: string;
      profilePoints: QuizContent["questions"][number]["answers"][number]["profilePoints"];
      points: number;
    }
  >();
  for (const question of content.questions) {
    for (const answer of question.answers) {
      answerIndex.set(answer.id, {
        questionId: question.id,
        profilePoints: answer.profilePoints,
        points: answer.points,
      });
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

  const scores: QuizProfileScores = Object.fromEntries(content.profiles.map((profile) => [profile.id, 0]));
  const answers: QuizAnswerChoice[] = [];
  let total = 0;
  for (const question of content.questions) {
    const answerId = chosenByQuestion.get(question.id) as string;
    answers.push({ questionId: question.id, answerId });
    total += answerIndex.get(answerId)?.points ?? 0;
    for (const { profileId, points } of answerIndex.get(answerId)?.profilePoints ?? []) {
      if (profileId in scores) scores[profileId] = (scores[profileId] ?? 0) + points;
    }
  }

  // `scoring.mode` décide seul du jeu de données lu (ADR 006 §2)
  if (content.scoring.mode === "ranges") {
    // Aucun profil ne contient le total : refus (fail secure), jamais de profil deviné
    const profileId = pickProfileByRange(content.profiles, total);
    if (!profileId) return { ok: false, error: "NO_PROFILE" };
    return { ok: true, profileId, answers, scores, totalScore: total, maxScore: quizScoreBounds(content).max };
  }
  const profileId = pickProfile(content.profiles, scores);
  if (!profileId) return { ok: false, error: "NO_PROFILE" };
  return { ok: true, profileId, answers, scores, totalScore: null, maxScore: null };
}

/** Score à montrer à la répondante : seulement en mode `ranges` avec `showScore`, sinon `null` (ADR 006 §6). */
export function resultScoreOf(
  content: Pick<QuizContent, "scoring">,
  computed: { totalScore: number | null; maxScore: number | null },
): QuizResultScore | null {
  const { mode, showScore } = content.scoring;
  if (mode !== "ranges" || !showScore || computed.totalScore === null || computed.maxScore === null) return null;
  return { total: computed.totalScore, max: computed.maxScore };
}

/* -------------------------------------------------------------------------- */
/* Couverture des plages de score (mode « ranges », ADR 006 §4-§5)            */
/* -------------------------------------------------------------------------- */

export type RangeCoverage = {
  /** Score minimal et maximal possibles : intervalle à couvrir. */
  min: number;
  max: number;
  /** Intervalles contigus de scores [de, à] ne menant à aucun profil. */
  gaps: [number, number][];
  /** Intervalles contigus de scores couverts par plusieurs profils (le plus prioritaire l'emporte). */
  overlaps: [number, number][];
  /** Profils sans plage. */
  missing: string[];
  /** Profils dont la plage a `min > max`. */
  invalid: string[];
  /** Profils (plage valide) qui ne l'emportent sur aucun score de [min, max]. */
  unreachable: string[];
};

/**
 * Couverture des plages sur les scores possibles (≤ 301 entiers) : source unique de l'éditeur de plages et de
 * `validateForPublish`. Les plages manquantes ou invalides ne couvrent rien. Lit `scoreRange` quel que soit le mode.
 */
export function rangeCoverage(content: Pick<QuizContent, "profiles" | "questions">): RangeCoverage {
  const { min, max } = quizScoreBounds(content);
  const missing = content.profiles.filter((profile) => profile.scoreRange === null).map((profile) => profile.id);
  const invalid = content.profiles
    .filter((profile) => profile.scoreRange !== null && profile.scoreRange.min > profile.scoreRange.max)
    .map((profile) => profile.id);
  const valid = content.profiles.filter(
    (profile) => profile.scoreRange && profile.scoreRange.min <= profile.scoreRange.max,
  );

  const gaps: [number, number][] = [];
  const overlaps: [number, number][] = [];
  const winners = new Set<string>();
  const extend = (runs: [number, number][], score: number) => {
    const last = runs[runs.length - 1];
    if (last && last[1] === score - 1) last[1] = score;
    else runs.push([score, score]);
  };
  for (let score = min; score <= max; score++) {
    const covering = valid.filter((profile) => {
      const range = profile.scoreRange as QuizScoreRange;
      return score >= range.min && score <= range.max;
    }).length;
    if (covering === 0) extend(gaps, score);
    else {
      if (covering > 1) extend(overlaps, score);
      const winner = pickProfileByRange(valid, score);
      if (winner) winners.add(winner);
    }
  }
  const unreachable = valid.filter((profile) => !winners.has(profile.id)).map((profile) => profile.id);
  return { min, max, gaps, overlaps, missing, invalid, unreachable };
}

export type QuizScoreWarning =
  | { code: "RANGE_OVERLAP"; from: number; to: number; profileIds: string[]; message: string }
  | { code: "RANGE_UNREACHABLE"; profileId: string; message: string };

const scoreSpan = (from: number, to: number) =>
  from === to ? `Le score ${from} est` : `Les scores ${from} à ${to} sont`;

/**
 * Avertissements NON bloquants du mode `ranges` (jamais dans `PublishIssue`) : chevauchement de plages et plage jamais
 * obtenue. Liste vide en mode `profiles`.
 */
export function quizScoreWarnings(content: QuizContent): QuizScoreWarning[] {
  if (content.scoring.mode !== "ranges") return [];
  const coverage = rangeCoverage(content);
  const names = new Map(
    content.profiles.map((profile, index) => [profile.id, profile.name.trim() || `Profil ${index + 1}`]),
  );
  const warnings: QuizScoreWarning[] = [];
  for (const [from, to] of coverage.overlaps) {
    const profileIds = content.profiles
      .filter((profile) => {
        const range = profile.scoreRange;
        return range !== null && range.min <= range.max && range.min <= to && range.max >= from;
      })
      .map((profile) => profile.id);
    warnings.push({
      code: "RANGE_OVERLAP",
      from,
      to,
      profileIds,
      message: `${scoreSpan(from, to)} couvert${from === to ? "" : "s"} par plusieurs profils ; c'est le profil de priorité la plus haute qui l'emporte.`,
    });
  }
  for (const profileId of coverage.unreachable) {
    warnings.push({
      code: "RANGE_UNREACHABLE",
      profileId,
      message: `Profil « ${names.get(profileId)} » : aucun score possible ne mène à ce profil (plage hors des scores possibles ou recouverte par un profil prioritaire).`,
    });
  }
  return warnings;
}

/** Seuil sous lequel un profil est signalé « peu probable » (part du plus haut potentiel), non bloquant. */
export const PROFILE_UNLIKELY_SHARE = 0.5;

export type ProfilePotential = {
  profileId: string;
  /** Somme, sur les questions, du maximum de points que le profil peut y recevoir (choix unique). */
  potential: number;
  /** Potentiel / plus haut potentiel (0 si aucun profil n'a de point). */
  share: number;
  /** `share < 0,5` : déséquilibre signalé dans le constructeur (jamais bloquant). */
  isUnlikely: boolean;
};

/** Potentiel de chaque profil, dans l'ordre de définition (étapes Profils et Questions du constructeur). */
export function profilePotential(content: QuizContent): ProfilePotential[] {
  const potentials = content.profiles.map((profile) => {
    let potential = 0;
    for (const question of content.questions) {
      let best = 0;
      for (const answer of question.answers) {
        const entry = answer.profilePoints.find((candidate) => candidate.profileId === profile.id);
        if (entry && entry.points > best) best = entry.points;
      }
      potential += best;
    }
    return { profileId: profile.id, potential };
  });
  const highest = Math.max(0, ...potentials.map((entry) => entry.potential));
  return potentials.map((entry) => {
    const share = highest > 0 ? entry.potential / highest : 0;
    return { ...entry, share, isUnlikely: highest > 0 && share < PROFILE_UNLIKELY_SHARE };
  });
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

export type ProfileScoreSnapshot = { profileId: string; profileName: string; points: number };

/** Points par profil (noms copiés), triés par points décroissants puis ordre de définition, pour l'Activité. */
export function buildScoreSnapshot(content: QuizContent, scores: Readonly<QuizProfileScores>): ProfileScoreSnapshot[] {
  return content.profiles
    .map((profile, index) => ({
      profileId: profile.id,
      profileName: profile.name,
      points: scores[profile.id] ?? 0,
      index,
    }))
    .sort((a, b) => b.points - a.points || a.index - b.index)
    .map(({ index: _index, ...snapshot }) => snapshot);
}

/* -------------------------------------------------------------------------- */
/* Vues publiques                                                             */
/* -------------------------------------------------------------------------- */

/** Capture publique : configuration du formulaire, rien d'autre. */
export type PublicQuizCapture = {
  mode: QuizCaptureMode;
  text: string;
  consentLabel: string;
  fields: { firstName: QuizFieldMode; lastName: QuizFieldMode; phone: QuizFieldMode };
  extraFields: QuizExtraField[];
  heardFrom: QuizCapture["heardFrom"];
};

/** Contenu public : SANS profils, ni points des réponses, ni plages, ni `tagId` (le résultat n'est pas prévisible). */
export type PublicQuizContent = {
  /** Le résultat portera-t-il le score ? (mode `ranges` et `showScore`) : seul réglage du calcul exposé. */
  showScore: boolean;
  introduction: string;
  questions: { id: string; text: string; answers: { id: string; text: string }[] }[];
  capture: PublicQuizCapture;
};

export function toPublicContent(content: QuizContent): PublicQuizContent {
  const { capture } = content;
  return {
    showScore: content.scoring.mode === "ranges" && content.scoring.showScore,
    introduction: content.introduction,
    questions: content.questions.map((question) => ({
      id: question.id,
      text: question.text,
      answers: question.answers.map((answer) => ({ id: answer.id, text: answer.text })),
    })),
    capture: {
      mode: capture.mode,
      text: capture.text,
      consentLabel: capture.consentLabel,
      fields: { firstName: capture.fields.firstName, lastName: capture.fields.lastName, phone: capture.fields.phone },
      extraFields: capture.extraFields.map((field) =>
        field.type === "choice"
          ? { id: field.id, label: field.label, required: field.required, type: "choice", options: [...field.options] }
          : { id: field.id, label: field.label, required: field.required, type: "text" },
      ),
      heardFrom: {
        enabled: capture.heardFrom.enabled,
        options: [...capture.heardFrom.options],
        allowOther: capture.heardFrom.allowOther,
      },
    },
  };
}

/** Partie du résultat débloquée par la capture en mode « après le résultat, obligatoire ». */
export type QuizResultDetails = {
  strengths: string[];
  improvements: string[];
  recommendations: string[];
  ctaLabel: string | null;
  ctaUrl: string | null;
};

/** Page de résultat (principe 70/30) : titre et texte toujours ; `details` nul tant que la capture obligatoire manque. */
export type QuizResultScore = { total: number; max: number };

/**
 * `score` : non nul seulement en mode `ranges` avec `showScore` ; jamais verrouillé (il accompagne titre et texte).
 */
export type QuizResultView = {
  title: string;
  text: string;
  score: QuizResultScore | null;
  details: QuizResultDetails | null;
};

const nonEmpty = (items: readonly string[]) => items.map((item) => item.trim()).filter((item) => item !== "");

/** Appel à l'action valide (lien http(s)) ; sinon les deux valeurs sont nulles. */
function ctaOf(profile: QuizProfile): { ctaLabel: string | null; ctaUrl: string | null } {
  const hasCta = profile.ctaUrl !== "" && isHttpUrl(profile.ctaUrl);
  return { ctaLabel: hasCta ? profile.ctaLabel || null : null, ctaUrl: hasCta ? profile.ctaUrl : null };
}

export function buildResultView(
  profile: QuizProfile,
  { isLocked, score = null }: { isLocked: boolean; score?: QuizResultScore | null },
): QuizResultView {
  return {
    title: profile.resultTitle || profile.name,
    text: profile.resultText,
    score: score ? { total: score.total, max: score.max } : null,
    details: isLocked
      ? null
      : {
          strengths: nonEmpty(profile.strengths),
          improvements: nonEmpty(profile.improvements),
          recommendations: nonEmpty(profile.recommendations),
          ...ctaOf(profile),
        },
  };
}

/** Le résultat est-il verrouillé jusqu'à la capture ? (seulement « après le résultat, obligatoire »). */
export function isResultLocked(mode: QuizCaptureMode): boolean {
  return mode === "after_result_required";
}

/* -------------------------------------------------------------------------- */
/* Coordonnées laissées par la répondante                                    */
/* -------------------------------------------------------------------------- */

/** Coordonnées envoyées (route publique ou formulaire) : chaînes brutes, champs absents = non renseignés. */
export type CaptureContactInput = {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  consent: boolean;
  heardFrom?: string;
  extraFields?: { fieldId: string; value: string }[];
};

/** Coordonnées normalisées, prêtes pour l'upsert et l'Activité. Un champ masqué ou vide vaut `null`. */
export type CaptureContactData = {
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  consent: boolean;
  heardFrom: string | null;
  /** Champs complémentaires renseignés, dans l'ordre de définition, libellés tels qu'affichés. */
  extraFields: { id: string; label: string; value: string }[];
};

export type CaptureIssueField = "email" | "firstName" | "lastName" | "phone" | "heardFrom" | "extraField";
export type CaptureIssueCode = "REQUIRED" | "INVALID" | "NOT_ALLOWED";

export type CaptureIssue = {
  field: CaptureIssueField;
  code: CaptureIssueCode;
  /** Identifiant du champ complémentaire concerné (`field === "extraField"`). */
  fieldId?: string;
  /** Message en français, prêt à afficher. */
  message: string;
};

export type CaptureValidation = { ok: true; data: CaptureContactData } | { ok: false; issues: CaptureIssue[] };

/** Nombre minimal de chiffres d'un numéro de téléphone. */
export const PHONE_MIN_DIGITS = 6;
const NAME_MAX_LENGTH = 100;
const HEARD_FROM_MAX_LENGTH = 100;

const STANDARD_FIELDS = [
  { key: "firstName", label: "votre prénom" },
  { key: "lastName", label: "votre nom" },
  { key: "phone", label: "votre numéro de téléphone" },
] as const;

/**
 * Coordonnées conformes à la configuration de la capture (spec §4, partagé navigateur / serveur) : e-mail toujours
 * exigé ; champ masqué renseigné → refus ; champ obligatoire absent ou vide → refus ; téléphone au format de la
 * Phase 1 avec au moins 6 chiffres ; champs complémentaires de la version, sans doublon, obligatoires renseignés,
 * valeur d'une liste parmi ses choix, texte ≤ 300 ; « connu par » parmi les choix (ou « Autre » s'il est permis).
 */
export function validateCaptureInput(
  capture: PublicQuizCapture | QuizCapture,
  input: CaptureContactInput,
): CaptureValidation {
  const issues: CaptureIssue[] = [];

  const email = emailSchema.safeParse(input.email);
  if (input.email.trim() === "") {
    issues.push({ field: "email", code: "REQUIRED", message: "Indiquez votre adresse e-mail." });
  } else if (!email.success) {
    issues.push({
      field: "email",
      code: "INVALID",
      message: "Cette adresse e-mail n'est pas valide (exemple : prenom@domaine.fr).",
    });
  }

  const standard: Record<(typeof STANDARD_FIELDS)[number]["key"], string | null> = {
    firstName: null,
    lastName: null,
    phone: null,
  };
  for (const { key, label } of STANDARD_FIELDS) {
    const mode = capture.fields[key];
    const value = (input[key] ?? "").trim();
    if (mode === "hidden") {
      if (value !== "") issues.push({ field: key, code: "NOT_ALLOWED", message: "Ce champ n'est pas demandé." });
      continue;
    }
    if (value === "") {
      if (mode === "required") issues.push({ field: key, code: "REQUIRED", message: `Indiquez ${label}.` });
      continue;
    }
    if (key === "phone") {
      const phone = phoneSchema.safeParse(value);
      const digits = value.replace(/\D/g, "").length;
      if (!phone.success || digits < PHONE_MIN_DIGITS) {
        issues.push({ field: "phone", code: "INVALID", message: "Ce numéro de téléphone n'est pas valide." });
        continue;
      }
    } else if (value.length > NAME_MAX_LENGTH || value.includes("\0")) {
      issues.push({ field: key, code: "INVALID", message: "Ce champ est trop long (100 caractères au plus)." });
      continue;
    }
    standard[key] = value;
  }

  // Champs complémentaires
  const provided = new Map<string, string>();
  for (const entry of input.extraFields ?? []) {
    if (provided.has(entry.fieldId)) {
      issues.push({ field: "extraField", code: "INVALID", fieldId: entry.fieldId, message: "Champ envoyé deux fois." });
      continue;
    }
    provided.set(entry.fieldId, entry.value.trim());
  }
  const known = new Set(capture.extraFields.map((field) => field.id));
  for (const fieldId of provided.keys()) {
    if (!known.has(fieldId)) {
      issues.push({ field: "extraField", code: "NOT_ALLOWED", fieldId, message: "Ce champ n'est pas demandé." });
    }
  }
  const extraFields: CaptureContactData["extraFields"] = [];
  for (const field of capture.extraFields) {
    const value = provided.get(field.id) ?? "";
    if (value === "") {
      if (field.required) {
        issues.push({
          field: "extraField",
          code: "REQUIRED",
          fieldId: field.id,
          message: `Répondez à « ${field.label} ».`,
        });
      }
      continue;
    }
    const isValid =
      field.type === "choice"
        ? field.options.includes(value)
        : value.length <= QUIZ_EXTRA_FIELD_VALUE_MAX_LENGTH && !value.includes("\0");
    if (!isValid) {
      issues.push({
        field: "extraField",
        code: "INVALID",
        fieldId: field.id,
        message:
          field.type === "choice"
            ? `« ${field.label} » : choisissez une des propositions.`
            : `« ${field.label} » : 300 caractères au plus.`,
      });
      continue;
    }
    extraFields.push({ id: field.id, label: field.label, value });
  }

  // « Comment nous avez-vous connu ? » : désactivé = valeur ignorée
  let heardFrom: string | null = null;
  const heardFromValue = (input.heardFrom ?? "").trim();
  if (capture.heardFrom.enabled && heardFromValue !== "") {
    const isAllowed = capture.heardFrom.options.includes(heardFromValue) || capture.heardFrom.allowOther;
    if (!isAllowed || heardFromValue.length > HEARD_FROM_MAX_LENGTH || heardFromValue.includes("\0")) {
      issues.push({ field: "heardFrom", code: "INVALID", message: "Choisissez une des propositions." });
    } else {
      heardFrom = heardFromValue;
    }
  }

  if (issues.length > 0 || !email.success) return { ok: false, issues };
  return {
    ok: true,
    data: {
      email: email.data,
      firstName: standard.firstName,
      lastName: standard.lastName,
      phone: standard.phone,
      consent: input.consent,
      heardFrom,
      extraFields,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Contrôles avant publication                                                */
/* -------------------------------------------------------------------------- */

/** Étapes du constructeur (identifiants stables, libellés traduits par l'interface). */
export const QUIZ_BUILDER_STEPS = [
  "informations",
  "profils",
  "questions",
  "resultats",
  "capture",
  "publication",
] as const;
export type QuizBuilderStep = (typeof QUIZ_BUILDER_STEPS)[number];

export type PublishIssueCode =
  | "TITLE_EMPTY"
  | "SLUG_INVALID"
  | "NO_PROFILE"
  | "PROFILE_NAME_EMPTY"
  | "NO_QUESTION"
  | "QUESTION_TEXT_EMPTY"
  | "TOO_FEW_ANSWERS"
  | "ANSWER_EMPTY"
  | "ANSWER_WITHOUT_POINTS"
  | "ANSWER_UNKNOWN_PROFILE"
  | "PROFILE_UNREACHABLE"
  | "SCORE_ALL_ZERO"
  | "RANGE_MISSING"
  | "RANGE_INVALID"
  | "RANGE_GAP"
  | "PROFILE_RESULT_EMPTY"
  | "PROFILE_TAG_MISSING"
  | "CTA_URL_INVALID"
  | "CTA_LABEL_EMPTY"
  | "RESULT_ITEM_EMPTY"
  | "CAPTURE_NOTHING_LOCKED"
  | "CONSENT_LABEL_EMPTY"
  | "HEARD_FROM_NO_OPTION"
  | "EXTRA_FIELD_LABEL_EMPTY"
  | "EXTRA_FIELD_TOO_FEW_OPTIONS"
  | "EXTRA_FIELD_OPTION_INVALID";

export type PublishIssue = {
  step: Exclude<QuizBuilderStep, "publication">;
  code: PublishIssueCode;
  /** Message en français, prêt à afficher. */
  message: string;
  /** Élément concerné, pour que l'interface y renvoie. */
  questionId?: string;
  answerId?: string;
  profileId?: string;
  /** Champ complémentaire concerné (étape Capture). */
  extraFieldId?: string;
  /** Scores concernés (`RANGE_GAP`) : bornes incluses. */
  scoreFrom?: number;
  scoreTo?: number;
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

const RESULT_LISTS = [
  { key: "strengths", name: "forces" },
  { key: "improvements", name: "axes de progrès" },
  { key: "recommendations", name: "recommandations" },
] as const;

/**
 * Contrôles bloquants (PRD §2.4, spec §5 révisée le 2026-11-29), chacun rattaché à son étape. Liste vide = publiable.
 * `tagIds` : Étiquettes existant réellement dans le workspace (relues en base par l'appelant).
 * Le potentiel des profils (`profilePotential`) n'est PAS un contrôle bloquant.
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
  const isRanges = content.scoring.mode === "ranges";
  const profileNames = new Map(
    content.profiles.map((profile, index) => [profile.id, `Profil ${label(profile.name, String(index + 1))}`]),
  );

  // Informations
  if (title.trim() === "") {
    issues.push({ step: "informations", code: "TITLE_EMPTY", message: "Donnez un titre au quiz." });
  }
  if (slug !== undefined && !isValidQuizSlug(slug)) {
    issues.push({ step: "informations", code: "SLUG_INVALID", message: "L'adresse publique n'est pas valide." });
  }

  // Profils
  if (content.profiles.length === 0) {
    issues.push({ step: "profils", code: "NO_PROFILE", message: "Ajoutez au moins un profil." });
  }
  content.profiles.forEach((profile, index) => {
    if (profile.name.trim() === "") {
      issues.push({
        step: "profils",
        code: "PROFILE_NAME_EMPTY",
        message: `Profil ${index + 1} : donnez-lui un nom.`,
        profileId: profile.id,
      });
    }
  });

  // Questions
  if (content.questions.length === 0) {
    issues.push({ step: "questions", code: "NO_QUESTION", message: "Ajoutez au moins une question." });
  }
  const reachable = new Set<string>();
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
      const at = { step: "questions" as const, questionId: question.id, answerId: answer.id };
      const answerName = `${name}, réponse ${answerIndex + 1}`;
      if (answer.text.trim() === "") {
        issues.push({ ...at, code: "ANSWER_EMPTY", message: `${answerName} : saisissez le texte de la réponse.` });
      }
      // Mode « ranges » : les contrôles par profil portent sur le jeu inactif `profilePoints`, ils ne s'appliquent pas
      if (isRanges) return;
      if (answer.profilePoints.some((entry) => !profileNames.has(entry.profileId))) {
        issues.push({
          ...at,
          code: "ANSWER_UNKNOWN_PROFILE",
          message: `${answerName} : des points visent un profil supprimé.`,
        });
      }
      const scored = answer.profilePoints.filter((entry) => entry.points > 0 && profileNames.has(entry.profileId));
      for (const entry of scored) reachable.add(entry.profileId);
      if (scored.length === 0) {
        issues.push({
          ...at,
          code: "ANSWER_WITHOUT_POINTS",
          message: `${answerName} : donnez au moins un point à un profil.`,
        });
      }
    });
  });
  // Obtenabilité : contrôlée seulement s'il y a des questions (sinon NO_QUESTION suffit)
  if (content.questions.length > 0 && isRanges && quizScoreBounds(content).max === 0) {
    issues.push({
      step: "questions",
      code: "SCORE_ALL_ZERO",
      message:
        "Aucune réponse ne rapporte de point : le quiz ne distingue personne. Donnez des points à certaines réponses.",
    });
  }
  if (content.questions.length > 0 && !isRanges) {
    for (const profile of content.profiles) {
      if (!reachable.has(profile.id)) {
        issues.push({
          step: "questions",
          code: "PROFILE_UNREACHABLE",
          message: `${profileNames.get(profile.id)} : aucune réponse ne lui donne de point.`,
          profileId: profile.id,
        });
      }
    }
  }

  // Résultats
  const isLocked = isResultLocked(content.capture.mode);
  for (const profile of content.profiles) {
    const name = profileNames.get(profile.id) as string;
    const at = { step: "resultats" as const, profileId: profile.id };
    if (profile.resultText.trim() === "") {
      issues.push({ ...at, code: "PROFILE_RESULT_EMPTY", message: `${name} : rédigez le texte du résultat.` });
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
    for (const list of RESULT_LISTS) {
      if (profile[list.key].some((item) => item.trim() === "")) {
        issues.push({
          ...at,
          code: "RESULT_ITEM_EMPTY",
          message: `${name} : complétez ou retirez les ${list.name} vides.`,
        });
      }
    }
    if (isLocked) {
      const hasItems = RESULT_LISTS.some((list) => nonEmpty(profile[list.key]).length > 0);
      if (!hasItems && ctaOf(profile).ctaUrl === null) {
        issues.push({
          ...at,
          code: "CAPTURE_NOTHING_LOCKED",
          message: `${name} : la capture est obligatoire après le résultat, mais rien n'est à débloquer. Ajoutez une force, un axe de progrès, une recommandation ou un appel à l'action.`,
        });
      }
    }
  }

  // Plages de score (mode « ranges » seulement)
  if (isRanges) {
    const coverage = rangeCoverage(content);
    for (const profile of content.profiles) {
      const name = profileNames.get(profile.id) as string;
      if (coverage.missing.includes(profile.id)) {
        issues.push({
          step: "resultats",
          code: "RANGE_MISSING",
          message: `${name} : définissez sa plage de score.`,
          profileId: profile.id,
        });
      } else if (coverage.invalid.includes(profile.id)) {
        issues.push({
          step: "resultats",
          code: "RANGE_INVALID",
          message: `${name} : le score de début de la plage dépasse celui de fin.`,
          profileId: profile.id,
        });
      }
    }
    if (content.questions.length > 0) {
      const possible =
        coverage.min === coverage.max
          ? `le seul score possible est ${coverage.min}`
          : `les scores possibles vont de ${coverage.min} à ${coverage.max}`;
      for (const [from, to] of coverage.gaps) {
        issues.push({
          step: "resultats",
          code: "RANGE_GAP",
          message: `${from === to ? `Le score ${from} ne mène` : `Les scores ${from} à ${to} ne mènent`} à aucun profil (${possible}).`,
          scoreFrom: from,
          scoreTo: to,
        });
      }
    }
  }

  // Capture
  const { capture } = content;
  if (capture.consentLabel.trim() === "") {
    issues.push({ step: "capture", code: "CONSENT_LABEL_EMPTY", message: "Saisissez le libellé du consentement." });
  }
  if (capture.heardFrom.enabled && capture.heardFrom.options.length === 0) {
    issues.push({
      step: "capture",
      code: "HEARD_FROM_NO_OPTION",
      message: "« Comment nous avez-vous connu ? » : proposez au moins un choix.",
    });
  }
  capture.extraFields.forEach((field, index) => {
    const at = { step: "capture" as const, extraFieldId: field.id };
    const name = `Champ complémentaire ${label(field.label, String(index + 1))}`;
    if (field.label.trim() === "") {
      issues.push({
        ...at,
        code: "EXTRA_FIELD_LABEL_EMPTY",
        message: `Champ complémentaire ${index + 1} : saisissez son libellé.`,
      });
    }
    if (field.type === "choice") {
      const options = field.options.map((option) => option.trim());
      if (options.length < 2) {
        issues.push({ ...at, code: "EXTRA_FIELD_TOO_FEW_OPTIONS", message: `${name} : proposez au moins deux choix.` });
      }
      if (options.some((option) => option === "") || new Set(options).size !== options.length) {
        issues.push({
          ...at,
          code: "EXTRA_FIELD_OPTION_INVALID",
          message: `${name} : les choix doivent être renseignés et tous différents.`,
        });
      }
    }
  });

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
