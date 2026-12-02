import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { getDisplayName } from "@/lib/contact-format";
import { contactIdSchema } from "@/server/schemas/contacts";
import { listContactActivities } from "@/server/services/contact-activities";
import { getContact } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { listStageOptions, listTagOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { ActivityFeed } from "./_components/activity-feed";
import { ContactConsentPanel } from "./_components/contact-consent-panel";
import { ContactHeader } from "./_components/contact-header";
import { ContactInfo } from "./_components/contact-info";
import { ContactMoreActions } from "./_components/contact-more-actions";
import { ContactNotes } from "./_components/contact-notes";
import { ContactTags } from "./_components/contact-tags";
import { DeleteContactButton } from "./_components/delete-contact-button";

export const metadata: Metadata = {
  title: "Fiche contact",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const parsed = contactIdSchema.safeParse({ id: (await params).id });
  if (!parsed.success) notFound();

  // Contact inexistant ou d'un autre workspace : même réponse (le service filtre par workspace)
  const contact = await getContact(ctx, parsed.data.id);
  if (!contact) notFound();

  const canWrite = can(ctx.role, "write");
  const [stages, tagOptions, activities] = await Promise.all([
    listStageOptions(ctx),
    canWrite ? listTagOptions(ctx) : Promise.resolve([]),
    listContactActivities(ctx, contact.id),
  ]);
  const displayName = getDisplayName(contact);
  const stageColor = stages.find((stage) => stage.id === contact.pipelineStageId)?.color ?? null;

  return (
    <div className="space-y-6">
      <Link
        href="/contacts"
        className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" />
        Retour aux contacts
      </Link>

      <ContactHeader
        contact={contact}
        stageColor={stageColor}
        actions={
          <>
            {canWrite ? <ContactMoreActions contactId={contact.id} /> : null}
            {can(ctx.role, "delete") ? <DeleteContactButton contactId={contact.id} contactName={displayName} /> : null}
          </>
        }
      />

      <div className="grid gap-10 border-t pt-8 lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-14">
        <div className="min-w-0">
          <Panel title="Activité" description="Tout ce qui arrive à ce contact, du plus récent au plus ancien">
            <ActivityFeed
              contactId={contact.id}
              initialPage={activities.success ? activities.data : null}
              isReadOnly={!canWrite}
            />
          </Panel>
        </div>

        <aside aria-label="Informations du contact" className="min-w-0">
          <ContactInfo initialContact={contact} stages={stages} isReadOnly={!canWrite}>
            <Panel title="Étiquettes" description="Pour retrouver ce contact dans vos segments">
              <ContactTags
                contactId={contact.id}
                initialTags={contact.tags}
                availableTags={tagOptions}
                isReadOnly={!canWrite}
              />
            </Panel>
            <ContactConsentPanel consent={contact.consent} />
            <Panel title="Mémo" description="Ce qu'il faut toujours savoir sur ce contact">
              <ContactNotes contactId={contact.id} initialNotes={contact.notes} isReadOnly={!canWrite} />
            </Panel>
          </ContactInfo>
        </aside>
      </div>
    </div>
  );
}
