import { z } from "zod";

import { QUIZ_SLUG_MAX_LENGTH, QUIZ_SLUG_MIN_LENGTH, QUIZ_SLUG_REGEX, QUIZ_TITLE_MAX_LENGTH } from "@/db/constants";
import { jsonByteLength, QUIZ_CONTENT_MAX_BYTES, quizContentSchema } from "@/server/schemas/quiz-content";

const uuidSchema = z.uuid("Identifiant invalide");

/** Titre du brouillon : peut être vide pendant l'édition (exigé à la publication). */
export const quizTitleSchema = z
  .string("Titre invalide")
  .trim()
  .max(QUIZ_TITLE_MAX_LENGTH, "Titre trop long (120 caractères au maximum)")
  .refine((value) => !value.includes("\0"), "Caractère non autorisé");

/** Adresse publique : minuscules, chiffres et tirets simples, 3 à 80 caractères (même règle que le CHECK). */
export const quizSlugSchema = z
  .string("Adresse invalide")
  .trim()
  .min(QUIZ_SLUG_MIN_LENGTH, "Adresse trop courte (3 caractères au minimum)")
  .max(QUIZ_SLUG_MAX_LENGTH, "Adresse trop longue (80 caractères au maximum)")
  .regex(new RegExp(QUIZ_SLUG_REGEX), "Minuscules, chiffres et tirets uniquement");

export const quizIdSchema = z.strictObject({ quizId: uuidSchema });
export type QuizIdInput = z.input<typeof quizIdSchema>;

export const QUIZ_LIST_FILTERS = ["active", "draft", "published", "archived", "all"] as const;
export type QuizListFilter = (typeof QUIZ_LIST_FILTERS)[number];

/** Liste : `active` (par défaut) = tout sauf les quiz archivés. */
export const listQuizzesSchema = z.strictObject({
  status: z.enum(QUIZ_LIST_FILTERS).default("active"),
});
export type ListQuizzesInput = z.input<typeof listQuizzesSchema>;

export const createQuizSchema = z.strictObject({ title: quizTitleSchema });
export type CreateQuizInput = z.input<typeof createQuizSchema>;
export type CreateQuizData = z.output<typeof createQuizSchema>;

/**
 * Enregistrement automatique (« dernier écrit gagne ») : le document entier est envoyé.
 * Taille bornée à 128 Ko AVANT la validation détaillée.
 */
export const updateQuizDraftSchema = z
  .unknown()
  .refine((value) => jsonByteLength(value) <= QUIZ_CONTENT_MAX_BYTES, "Contenu trop volumineux")
  .pipe(
    z.strictObject({
      quizId: uuidSchema,
      title: quizTitleSchema.optional(),
      slug: quizSlugSchema.optional(),
      content: quizContentSchema,
    }),
  );
export type UpdateQuizDraftInput = z.input<(typeof updateQuizDraftSchema)["out"]>;
export type UpdateQuizDraftData = z.output<typeof updateQuizDraftSchema>;

/** Disponibilité d'une adresse (unique sur toute la plateforme) ; `quizId` : quiz en cours d'édition, ignoré. */
export const checkSlugSchema = z.strictObject({ slug: quizSlugSchema, quizId: uuidSchema.optional() });
export type CheckSlugInput = z.input<typeof checkSlugSchema>;

/** Statistiques : période facultative (dates ISO avec fuseau) ; défaut : depuis la première publication. */
export const quizStatsSchema = z
  .strictObject({
    quizId: uuidSchema,
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .transform((data) => ({
    quizId: data.quizId,
    from: data.from ? new Date(data.from) : undefined,
    to: data.to ? new Date(data.to) : undefined,
  }))
  .refine((data) => !data.from || !data.to || data.from <= data.to, "Période invalide");
export type QuizStatsInput = z.input<typeof quizStatsSchema>;
export type QuizStatsQuery = { quizId: string; from?: Date; to?: Date };
