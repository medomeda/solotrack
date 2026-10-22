import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

import { contactIdSchema } from "@/server/schemas/contacts";
import { getContact } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { listStageOptions, listTagOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { getDisplayName } from "../_components/contact-format";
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
    <div className="space-y-4">
      <div className="space-y-2">
        <Link
          href="/contacts"
          className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-4" />
          Retour aux contacts
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="break-words font-semibold text-2xl">{displayName}</h1>
          {can(ctx.role, "delete") ? <DeleteContactButton contactId={contact.id} contactName={displayName} /> : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section aria-labelledby="contact-info-title" className="space-y-3 rounded-lg border p-4">
            <h2 id="contact-info-title" className="font-medium">
              Informations
            </h2>
            <ContactInfo initialContact={contact} stages={stages} isReadOnly={!canWrite} />
            <ContactTags
              contactId={contact.id}
              initialTags={contact.tags}
              availableTags={tagOptions}
              isReadOnly={!canWrite}
            />
          </section>
          <section aria-labelledby="contact-notes-title" className="space-y-3 rounded-lg border p-4">
            <h2 id="contact-notes-title" className="font-medium">
              Notes
            </h2>
            <ContactNotes contactId={contact.id} initialNotes={contact.notes} isReadOnly={!canWrite} />
          </section>
        </div>

        <section
          aria-labelledby="contact-activity-title"
          className="flex min-h-48 flex-col rounded-lg border border-dashed p-4"
        >
          <h2 id="contact-activity-title" className="font-medium">
            Fil d'activité
          </h2>
          <p className="flex flex-1 items-center justify-center text-muted-foreground text-sm">
            Le fil d'activité s'affichera ici
          </p>
        </section>
      </div>
    </div>
  );
}
