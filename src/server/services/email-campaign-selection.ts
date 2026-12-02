/**
 * Lecture de la liste fixe d'une Campagne « sélection de contacts » (écran Destinataires de l'éditeur). Lecture seule,
 * additive : les écritures (création, ajout, retrait) restent dans `email-campaigns.ts`.
 */
import { and, asc, eq } from "drizzle-orm";

import { contacts, emailCampaignSelection } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";

export type SelectionContact = { id: string; firstName: string | null; lastName: string | null; email: string };

/** Nombre de contacts affichés d'emblée dans la liste (le décompte total vient de la Campagne). */
export const SELECTION_DISPLAY_LIMIT = 200;

export async function listCampaignSelection(ctx: WorkspaceContext, campaignId: string): Promise<SelectionContact[]> {
  return db
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email })
    .from(emailCampaignSelection)
    .innerJoin(
      contacts,
      and(
        eq(contacts.workspaceId, emailCampaignSelection.workspaceId),
        eq(contacts.id, emailCampaignSelection.contactId),
      ),
    )
    .where(
      and(eq(emailCampaignSelection.workspaceId, ctx.workspaceId), eq(emailCampaignSelection.campaignId, campaignId)),
    )
    .orderBy(asc(contacts.lastName), asc(contacts.email), asc(contacts.id))
    .limit(SELECTION_DISPLAY_LIMIT);
}
