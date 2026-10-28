import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArrowLeft, History } from "lucide-react";
import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { getDisplayName } from "@/lib/contact-format";
import { contactIdSchema } from "@/server/schemas/contacts";
import { getContact } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { listStageOptions, listTagOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { ContactHeader } from "./_components/contact-header";
import { ContactInfo } from "./_components/contact-info";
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
  const [stages, tagOptions] = await Promise.all([
    canWrite ? listStageOptions(ctx) : Promise.resolve([]),
    canWrite ? listTagOptions(ctx) : Promise.resolve([]),
  ]);
  const displayName = getDisplayName(contact);

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          href="/contacts"
          className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-4" />
          Retour aux contacts
        </Link>
        <ContactHeader
          contact={contact}
          actions={
            can(ctx.role, "delete") ? <DeleteContactButton contactId={contact.id} contactName={displayName} /> : null
          }
        />
      </div>

      <div className="grid gap-10 border-t pt-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ContactInfo
          initialContact={contact}
          stages={stages}
          isReadOnly={!canWrite}
          tagsSlot={
            <ContactTags
              contactId={contact.id}
              initialTags={contact.tags}
              availableTags={tagOptions}
              isReadOnly={!canWrite}
            />
          }
        />

        <div className="space-y-10">
          <Panel title="Notes">
            <ContactNotes contactId={contact.id} initialNotes={contact.notes} isReadOnly={!canWrite} />
          </Panel>
          <Panel title="Fil d'activité" description="Tout ce qui arrive à ce contact, du plus récent au plus ancien">
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
              <History className="size-5 text-muted-foreground" strokeWidth={1.75} aria-hidden />
              <p className="text-muted-foreground text-sm">Le fil d'activité s'affichera ici (épic 1.5).</p>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
