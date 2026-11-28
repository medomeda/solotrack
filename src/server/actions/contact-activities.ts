"use server";

import { revalidatePath } from "next/cache";

import type { Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { addNoteSchema, listActivitiesSchema } from "@/server/schemas/contact-activities";
import { addContactNote, listContactActivities } from "@/server/services/contact-activities";
import type { ContactActivity, ContactActivityPage } from "@/server/services/contact-types";

/** Entrée : `{ contactId: uuid, cursor?: string | null }`. Lecture : tous les rôles. */
export async function listContactActivitiesAction(input: unknown): Promise<Result<ContactActivityPage>> {
  return runAction(input, listActivitiesSchema, "read", (ctx, data) =>
    listContactActivities(ctx, data.contactId, { cursor: data.cursor }),
  );
}

/** Entrée : `{ contactId: uuid, content: string (rogné, 1-5000), kind?: "note" | "session" }`. Rôles : admin, editor. */
export async function addContactNoteAction(input: unknown): Promise<Result<ContactActivity>> {
  const result = await runAction(input, addNoteSchema, "write", (ctx, data) =>
    addContactNote(ctx, data.contactId, data.content, data.kind),
  );
  if (result.success) revalidatePath("/contacts/[id]", "page");
  return result;
}
