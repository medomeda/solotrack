import { z } from "zod";

import { PUBLIC_SESSION_ID_REGEX, TRAFFIC_FIELD_MAX_LENGTH } from "@/db/constants";
import { emailSchema } from "@/server/schemas/contacts";
import {
  QUIZ_EXTRA_FIELD_VALUE_MAX_LENGTH,
  QUIZ_MAX_EXTRA_FIELDS,
  QUIZ_MAX_QUESTIONS,
} from "@/server/schemas/quiz-content";

/** Taille maximale du corps de `POST /api/public/q/[slug]` (spec Phase 2 §7). */
export const PUBLIC_EVENT_MAX_BYTES = 16 * 1024;

const sessionId = z.string().regex(new RegExp(PUBLIC_SESSION_ID_REGEX));

const trafficField = z
  .string()
  .trim()
  .max(TRAFFIC_FIELD_MAX_LENGTH)
  .refine((value) => !value.includes("\0"))
  .optional()
  .transform((value) => (value ? value : undefined));

const traffic = {
  utm: z
    .strictObject({
      source: trafficField,
      medium: trafficField,
      campaign: trafficField,
      term: trafficField,
      content: trafficField,
    })
    .partial()
    .optional(),
  // Le serveur n'en garde que l'hôte
  referrer: z.string().max(500).optional(),
};

/** Texte saisi par la répondante : rogné, borné, sans caractère NUL. */
const publicText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes("\0"));

/**
 * Coordonnées laissées par la répondante (révisé le 2026-11-29, ADR 005 §4). L'e-mail est toujours exigé quand on
 * capture. La conformité à la configuration de LA version (champ masqué, obligatoire, choix d'une liste) n'est pas
 * exprimable ici : elle est vérifiée par `validateCaptureInput` dans le service (400 sinon).
 */
export const publicContactSchema = z.strictObject({
  email: emailSchema,
  firstName: publicText(100).optional(),
  lastName: publicText(100).optional(),
  phone: publicText(40).optional(),
  consent: z.boolean(),
  heardFrom: publicText(TRAFFIC_FIELD_MAX_LENGTH).optional(),
  extraFields: z
    .array(z.strictObject({ fieldId: z.uuid(), value: publicText(QUIZ_EXTRA_FIELD_VALUE_MAX_LENGTH) }))
    .max(QUIZ_MAX_EXTRA_FIELDS)
    .optional(),
});
export type PublicContact = z.output<typeof publicContactSchema>;

/**
 * Événements de la page publique. Objets STRICTS : aucune clé inconnue (ni workspace, ni score, ni profil).
 * `website` est un champ piège invisible : toute valeur non vide est refusée.
 * `complete` : `contact` exigé en mode « avant le résultat », refusé dans les modes « après » (contrôle serveur).
 * `capture` : capture différée d'une participation terminée (modes « après le résultat » seulement).
 */
export const publicQuizEventSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("visit"), sessionId, ...traffic }),
  z.strictObject({ type: z.literal("start"), sessionId, renderedVersionId: z.uuid(), ...traffic }),
  z.strictObject({
    type: z.literal("complete"),
    sessionId,
    answerIds: z.array(z.uuid()).min(1).max(QUIZ_MAX_QUESTIONS),
    contact: publicContactSchema.optional(),
    website: z.literal("").optional(),
    ...traffic,
  }),
  z.strictObject({
    type: z.literal("capture"),
    sessionId,
    submissionId: z.uuid(),
    contact: publicContactSchema,
    website: z.literal("").optional(),
  }),
]);
export type PublicQuizEvent = z.output<typeof publicQuizEventSchema>;
export type PublicQuizEventInput = z.input<typeof publicQuizEventSchema>;
export type PublicVisitEvent = Extract<PublicQuizEvent, { type: "visit" }>;
export type PublicStartEvent = Extract<PublicQuizEvent, { type: "start" }>;
export type PublicCompleteEvent = Extract<PublicQuizEvent, { type: "complete" }>;
export type PublicCaptureEvent = Extract<PublicQuizEvent, { type: "capture" }>;

/** Hôte du référent seulement (jamais l'URL complète, qui peut contenir des données personnelles). */
export function referrerHostOf(referrer: string | undefined): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.slice(0, TRAFFIC_FIELD_MAX_LENGTH) || null;
  } catch {
    return null;
  }
}
