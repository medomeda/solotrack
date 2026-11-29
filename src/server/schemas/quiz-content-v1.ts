import { z } from "zod";

/**
 * Contenu de quiz `schemaVersion: 1` (contrat du 28/11/2026, ADR 004 §1) — FIGÉ, ne plus modifier.
 * Sert uniquement à LIRE les versions publiées et les brouillons enregistrés avant l'ADR 005 ; ils sont convertis en v2
 * à la lecture (`upgradeQuizContentV1`, `quiz-content.ts`). L'écriture n'accepte que la v2.
 */

const QUIZ_V1_MAX_QUESTIONS = 30;
const QUIZ_V1_MAX_ANSWERS = 8;
const QUIZ_V1_MAX_PROFILES = 8;
const QUIZ_V1_MAX_HEARD_FROM_OPTIONS = 10;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes("\0"), "Caractère non autorisé");

const id = z.uuid("Identifiant invalide");

const quizAnswerSchemaV1 = z.strictObject({
  id,
  text: text(200),
  profileId: id.nullable(),
});

const quizQuestionSchemaV1 = z.strictObject({
  id,
  text: text(300),
  answers: z.array(quizAnswerSchemaV1).max(QUIZ_V1_MAX_ANSWERS),
});

const quizProfileSchemaV1 = z.strictObject({
  id,
  name: text(60),
  priority: z.number().int().min(0).max(100).default(0),
  resultTitle: text(160),
  resultText: text(4000),
  tagId: id.nullable(),
  ctaLabel: text(60),
  ctaUrl: text(500),
});

const quizHeardFromSchemaV1 = z.strictObject({
  enabled: z.boolean(),
  options: z.array(text(60).pipe(z.string().min(1))).max(QUIZ_V1_MAX_HEARD_FROM_OPTIONS),
  allowOther: z.boolean(),
});

const quizCaptureSchemaV1 = z.strictObject({
  text: text(600),
  consentLabel: text(400),
  heardFrom: quizHeardFromSchemaV1,
});

export const quizContentSchemaV1 = z.strictObject({
  schemaVersion: z.literal(1),
  introduction: text(2000),
  questions: z.array(quizQuestionSchemaV1).max(QUIZ_V1_MAX_QUESTIONS),
  profiles: z.array(quizProfileSchemaV1).max(QUIZ_V1_MAX_PROFILES),
  capture: quizCaptureSchemaV1,
});

export type QuizContentV1 = z.output<typeof quizContentSchemaV1>;
export type QuizContentV1Input = z.input<typeof quizContentSchemaV1>;
