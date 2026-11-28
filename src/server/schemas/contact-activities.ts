import { z } from "zod";

/** Taille d'une page du fil d'activité. */
export const ACTIVITIES_PAGE_SIZE = 30;
export const MAX_NOTE_LENGTH = 5000;

const uuidSchema = z.string().uuid("Identifiant invalide");

export const listActivitiesSchema = z.object({
  contactId: uuidSchema,
  cursor: z.string().max(200).nullish(),
});

export const addNoteSchema = z.object({
  contactId: uuidSchema,
  content: z
    .string()
    .trim()
    .min(1, "La note est vide")
    .max(MAX_NOTE_LENGTH, `La note ne peut pas dépasser ${MAX_NOTE_LENGTH} caractères`),
});
export type AddNoteInput = z.input<typeof addNoteSchema>;
