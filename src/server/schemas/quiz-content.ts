import { z } from "zod";

/**
 * Contenu d'un quiz (jsonb de `quizzes.content` et `quiz_versions.content`), ADR 004 §1 et spec Phase 2 §3.
 * Validé à l'écriture ET à la lecture (`parseStoredQuizContent`) : un contenu invalide en base est signalé, jamais exécuté.
 * Niveau « brouillon » permissif (champs vides admis, pour l'enregistrement automatique) ; les contrôles bloquants
 * de la publication sont dans `validateForPublish` (`src/lib/quiz-engine.ts`).
 * Contrat : toute évolution reste rétrocompatible (champs avec défaut) ; `schemaVersion` permet une conversion.
 */

export const QUIZ_MAX_QUESTIONS = 30;
export const QUIZ_MAX_ANSWERS = 8;
export const QUIZ_MAX_PROFILES = 8;
export const QUIZ_MAX_HEARD_FROM_OPTIONS = 10;
/** Borne de la Server Action d'enregistrement automatique (spec §3). */
export const QUIZ_CONTENT_MAX_BYTES = 128 * 1024;

/** Texte rogné, borné, sans caractère NUL (refusé par PostgreSQL dans un jsonb). */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes("\0"), "Caractère non autorisé");

const id = z.uuid("Identifiant invalide");

export const quizAnswerSchema = z.strictObject({
  id,
  text: text(200),
  profileId: id.nullable(),
});

export const quizQuestionSchema = z.strictObject({
  id,
  text: text(300),
  answers: z.array(quizAnswerSchema).max(QUIZ_MAX_ANSWERS),
});

export const quizProfileSchema = z.strictObject({
  id,
  name: text(60),
  // La plus haute l'emporte en cas d'égalité
  priority: z.number().int().min(0).max(100).default(0),
  resultTitle: text(160),
  resultText: text(4000),
  tagId: id.nullable(),
  ctaLabel: text(60),
  // http(s) vérifié à la publication
  ctaUrl: text(500),
});

export const quizHeardFromSchema = z.strictObject({
  enabled: z.boolean(),
  options: z.array(text(60).pipe(z.string().min(1))).max(QUIZ_MAX_HEARD_FROM_OPTIONS),
  allowOther: z.boolean(),
});

export const quizCaptureSchema = z.strictObject({
  text: text(600),
  consentLabel: text(400),
  heardFrom: quizHeardFromSchema,
});

export const quizContentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  introduction: text(2000),
  questions: z.array(quizQuestionSchema).max(QUIZ_MAX_QUESTIONS),
  // Ordre du tableau = ordre de définition (les profils ne sont pas réordonnables)
  profiles: z.array(quizProfileSchema).max(QUIZ_MAX_PROFILES),
  capture: quizCaptureSchema,
});

export type QuizAnswer = z.output<typeof quizAnswerSchema>;
export type QuizQuestion = z.output<typeof quizQuestionSchema>;
export type QuizProfile = z.output<typeof quizProfileSchema>;
export type QuizCapture = z.output<typeof quizCaptureSchema>;
export type QuizContent = z.output<typeof quizContentSchema>;
export type QuizContentInput = z.input<typeof quizContentSchema>;

/** Libellé de consentement par défaut : neutre, sans promesse d'envoi du résultat par e-mail (PRD §2.8 point 4). */
export const DEFAULT_CONSENT_LABEL =
  "J'accepte de recevoir des conseils et des offres par e-mail. Je peux me désinscrire à tout moment.";
export const DEFAULT_CAPTURE_TEXT = "Laissez votre prénom et votre e-mail pour découvrir votre profil.";
export const DEFAULT_HEARD_FROM_OPTIONS = ["Instagram", "Facebook", "LinkedIn", "Bouche-à-oreille"] as const;

/** Contenu d'un nouveau brouillon. */
export function defaultQuizContent(): QuizContent {
  return {
    schemaVersion: 1,
    introduction: "",
    questions: [],
    profiles: [],
    capture: {
      text: DEFAULT_CAPTURE_TEXT,
      consentLabel: DEFAULT_CONSENT_LABEL,
      heardFrom: { enabled: false, options: [...DEFAULT_HEARD_FROM_OPTIONS], allowOther: true },
    },
  };
}

/** Lecture défensive d'un contenu stocké : `null` s'il ne respecte pas le contrat (jamais exécuté tel quel). */
export function parseStoredQuizContent(value: unknown): QuizContent | null {
  const parsed = quizContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Taille approximative (octets UTF-8) d'une valeur sérialisée en JSON ; `Infinity` si non sérialisable. */
export function jsonByteLength(value: unknown): number {
  try {
    // `JSON.stringify(undefined)` renvoie undefined à l'exécution : `String` le ramène à une chaîne
    return Buffer.byteLength(String(JSON.stringify(value)), "utf8");
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Comparaison structurelle de deux contenus validés (l'ordre des clés suit le schéma Zod, pas celui du jsonb). */
export function isSameQuizContent(a: QuizContent, b: QuizContent): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
