import { z } from "zod";

import { hasControlChars } from "@/lib/control-chars";
import { FIRST_NAME_FALLBACK_MAX_LENGTH, findForbiddenTokens } from "@/lib/email-variables";

/** Limites du contenu d'une Campagne (ADR 008 §13). */
export const EMAIL_BLOCKS_MAX = 50;
export const EMAIL_URL_MAX_LENGTH = 2000;
const HEADING_MAX = 150;
const BUTTON_LABEL_MAX = 40;
const SPAN_TEXT_MAX = 5000;
const SPANS_MAX = 50;
const ITEMS_MAX = 50;
const BULLETS_MAX = 30;

/**
 * Lien autorisé : `http:` ou `https:` seulement, sans identifiants, 2 000 caractères au plus.
 * Renvoie l'URL normalisée ou `null` (`javascript:`, `data:`, `mailto:`… refusés). Utilisée à l'enregistrement ET au rendu.
 */
export function safeHttpUrl(raw: string): string | null {
  if (raw.length > EMAIL_URL_MAX_LENGTH || /\s/.test(raw) || hasControlChars(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const urlSchema = z.string().refine((value) => safeHttpUrl(value) !== null, "Lien invalide (http ou https seulement)");

const textSpanSchema = z.strictObject({
  text: z.string().min(1).max(SPAN_TEXT_MAX),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  href: urlSchema.optional(),
});
const variableSpanSchema = z.strictObject({ variable: z.literal("firstName") });
export const spanSchema = z.union([textSpanSchema, variableSpanSchema]);

const paragraphSchema = z.strictObject({ kind: z.literal("paragraph"), spans: z.array(spanSchema).max(SPANS_MAX) });
const bulletListSchema = z.strictObject({
  kind: z.literal("bullets"),
  items: z.array(z.array(spanSchema).max(SPANS_MAX)).min(1).max(BULLETS_MAX),
});

const blockId = z.string().min(1).max(64);

export const emailBlockSchema = z.discriminatedUnion("type", [
  z.strictObject({ id: blockId, type: z.literal("heading"), text: z.string().min(1).max(HEADING_MAX) }),
  z.strictObject({
    id: blockId,
    type: z.literal("text"),
    items: z
      .array(z.discriminatedUnion("kind", [paragraphSchema, bulletListSchema]))
      .min(1)
      .max(ITEMS_MAX),
  }),
  z.strictObject({
    id: blockId,
    type: z.literal("button"),
    label: z.string().trim().min(1).max(BUTTON_LABEL_MAX),
    url: urlSchema,
  }),
  z.strictObject({ id: blockId, type: z.literal("divider") }),
  z.strictObject({ id: blockId, type: z.literal("logo") }),
]);

/** Document de contenu : version 1, valeur de remplacement du prénom, 50 blocs au plus. Jamais de HTML. */
export const emailContentSchema = z.strictObject({
  version: z.literal(1),
  firstNameFallback: z
    .string()
    .trim()
    .max(FIRST_NAME_FALLBACK_MAX_LENGTH)
    .refine((v) => !/[\r\n]/.test(v)),
  blocks: z.array(emailBlockSchema).max(EMAIL_BLOCKS_MAX),
});
export type EmailContent = z.output<typeof emailContentSchema>;
export type EmailBlock = z.output<typeof emailBlockSchema>;
export type EmailSpan = z.output<typeof spanSchema>;

export const EMPTY_EMAIL_CONTENT: EmailContent = { version: 1, firstNameFallback: "", blocks: [] };

/** Lecture tolérante d'un contenu stocké : `null` si illisible (le lancement le refuse, l'aperçu l'ignore). */
export function parseStoredEmailContent(raw: unknown): EmailContent | null {
  const parsed = emailContentSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Objet : 200 caractères, sans retour à la ligne, seul le jeton `{{prenom}}` est permis. */
export const emailSubjectSchema = z
  .string()
  .max(200, "Objet trop long (200 caractères au maximum)")
  .refine((value) => !/[\r\n]/.test(value), "L'objet ne peut pas contenir de retour à la ligne")
  .refine((value) => findForbiddenTokens(value).length === 0, "Seule la variable prénom est autorisée dans l'objet");
export const emailPreviewTextSchema = z
  .string()
  .max(150, "Texte d'aperçu trop long (150 caractères au maximum)")
  .refine((value) => !/[\r\n]/.test(value), "Pas de retour à la ligne");
