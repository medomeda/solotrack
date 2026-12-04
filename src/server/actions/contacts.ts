"use server";

import { revalidatePath } from "next/cache";

import type { z } from "zod";

import { fail, type Result } from "@/lib/result";
import { scheduleDispatch } from "@/server/email/schedule-dispatch";
import {
  changeContactStageSchema,
  contactIdSchema,
  contactTagLinkSchema,
  createContactSchema,
  updateContactNotesSchema,
  updateContactSchema,
} from "@/server/schemas/contacts";
import type { ContactDetail, TagOption } from "@/server/services/contact-types";
import {
  addTagToContact,
  changeContactStage,
  createContact,
  deleteContact,
  removeTagFromContact,
  updateContact,
  updateContactNotes,
} from "@/server/services/contacts";
import { can, type WorkspaceAction } from "@/server/services/permissions";
import { getWorkspaceContext, type WorkspaceContext } from "@/server/services/workspace-context";

/**
 * Ordre de security.md §1 : contexte workspace -> validation Zod -> rôle -> service -> revalidation.
 * Le workspace vient uniquement de la session, jamais de l'entrée.
 */
async function runAction<S extends z.ZodType, T>(
  input: unknown,
  schema: S,
  action: WorkspaceAction,
  run: (ctx: WorkspaceContext, data: z.output<S>) => Promise<Result<T>>,
): Promise<Result<T>> {
  const ctx = await getWorkspaceContext();
  if (!ctx) return fail("UNAUTHORIZED");

  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION");

  if (!can(ctx.role, action)) return fail("FORBIDDEN");

  const result = await run(ctx, parsed.data);
  if (result.success) {
    revalidatePath("/contacts");
    revalidatePath("/contacts/[id]", "page");
  }
  return result;
}

export async function createContactAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, createContactSchema, "write", (ctx, data) => createContact(ctx, data));
}

export async function updateContactAction(input: unknown): Promise<Result<ContactDetail>> {
  return runAction(input, updateContactSchema, "write", (ctx, data) => updateContact(ctx, data.id, data.patch));
}

export async function updateContactNotesAction(input: unknown): Promise<Result<{ savedAt: string }>> {
  return runAction(input, updateContactNotesSchema, "write", (ctx, data) =>
    updateContactNotes(ctx, data.id, data.notes),
  );
}

export async function changeContactStageAction(
  input: unknown,
): Promise<Result<{ pipelineStageId: string; stageName: string }>> {
  const result = await runAction(input, changeContactStageSchema, "write", (ctx, data) =>
    changeContactStage(ctx, data.id, data.pipelineStageId),
  );
  if (result.success) revalidatePath("/parcours");
  return result;
}

/** `enrolled` : inscriptions aux Séquences créées ; > 0 lance la file après la réponse (premier e-mail immédiat). */
export async function addTagToContactAction(input: unknown): Promise<Result<{ tags: TagOption[]; enrolled: number }>> {
  return runAction(input, contactTagLinkSchema, "write", async (ctx, data) => {
    const result = await addTagToContact(ctx, data.contactId, data.tagId);
    if (result.success && result.data.enrolled > 0) scheduleDispatch(ctx.workspaceId);
    return result;
  });
}

export async function removeTagFromContactAction(input: unknown): Promise<Result<{ tags: TagOption[] }>> {
  return runAction(input, contactTagLinkSchema, "write", (ctx, data) =>
    removeTagFromContact(ctx, data.contactId, data.tagId),
  );
}

export async function deleteContactAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, contactIdSchema, "delete", (ctx, data) => deleteContact(ctx, data.id));
}
