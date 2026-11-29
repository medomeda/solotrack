import { z } from "zod";

import { PUBLIC_SESSION_ID_REGEX, TRAFFIC_FIELD_MAX_LENGTH } from "@/db/constants";
import { emailSchema } from "@/server/schemas/contacts";
import { QUIZ_MAX_QUESTIONS } from "@/server/schemas/quiz-content";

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

/**
 * Événements de la page publique. Objets STRICTS : aucune clé inconnue (ni workspace, ni score, ni profil).
 * `website` est un champ piège invisible : toute valeur non vide est refusée.
 */
export const publicQuizEventSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("visit"), sessionId, ...traffic }),
  z.strictObject({ type: z.literal("start"), sessionId, renderedVersionId: z.uuid(), ...traffic }),
  z.strictObject({
    type: z.literal("complete"),
    sessionId,
    answerIds: z.array(z.uuid()).min(1).max(QUIZ_MAX_QUESTIONS),
    email: emailSchema,
    firstName: z
      .string()
      .trim()
      .max(100)
      .refine((value) => !value.includes("\0"))
      .optional(),
    consent: z.boolean(),
    heardFrom: z
      .string()
      .trim()
      .max(TRAFFIC_FIELD_MAX_LENGTH)
      .refine((value) => !value.includes("\0"))
      .optional(),
    website: z.literal("").optional(),
    ...traffic,
  }),
]);
export type PublicQuizEvent = z.output<typeof publicQuizEventSchema>;
export type PublicQuizEventInput = z.input<typeof publicQuizEventSchema>;
export type PublicVisitEvent = Extract<PublicQuizEvent, { type: "visit" }>;
export type PublicStartEvent = Extract<PublicQuizEvent, { type: "start" }>;
export type PublicCompleteEvent = Extract<PublicQuizEvent, { type: "complete" }>;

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
