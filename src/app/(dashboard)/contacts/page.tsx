import Link from "next/link";
import { redirect } from "next/navigation";

import { Upload, Users } from "lucide-react";
import type { Metadata } from "next";

import { NewContactDialog } from "@/components/contacts/new-contact-dialog";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { hasActiveContactFilters, parseContactListQuery } from "@/server/schemas/contact-filters";
import { listContacts } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { listSegments } from "@/server/services/segments";
import {
  countWorkspaceContacts,
  listSourceOptions,
  listStageOptions,
  listTagOptions,
} from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { describeContactTotal } from "./_components/contact-list-helpers";
import { ContactsView } from "./_components/contacts-view";

export const metadata: Metadata = {
  title: "Contacts",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const query = parseContactListQuery(await searchParams);
  const canWrite = can(ctx.role, "write");
  const hasFilters = hasActiveContactFilters(query);
  const [contacts, stages, tags, sources, segments, overallTotal] = await Promise.all([
    listContacts(ctx, query),
    listStageOptions(ctx),
    listTagOptions(ctx),
    listSourceOptions(ctx),
    listSegments(ctx, { withCount: false }),
    // Le total sans filtre ne sert qu'au résumé « x résultats sur y contacts »
    hasFilters ? countWorkspaceContacts(ctx) : Promise.resolve(0),
  ]);

  // L'état « base vide » ne concerne que l'absence de contact sans aucun filtre
  if (contacts.total === 0 && !hasFilters) {
    return (
      <div className="space-y-6">
        <PageHeader title="Contacts" />
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users />
            </EmptyMedia>
            <EmptyTitle>Aucun contact pour le moment</EmptyTitle>
            <EmptyDescription>
              {canWrite
                ? "Importez vos contacts depuis un fichier CSV ou créez votre premier contact pour commencer à suivre vos prospects."
                : "Aucun contact n'a encore été ajouté à cet espace de travail."}
            </EmptyDescription>
          </EmptyHeader>
          {canWrite ? (
            <EmptyContent>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild className="cursor-pointer">
                  <Link href="/contacts/import">
                    <Upload />
                    Importer des contacts
                  </Link>
                </Button>
                <NewContactDialog stages={stages} variant="outline" />
              </div>
            </EmptyContent>
          ) : null}
        </Empty>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contacts"
        description={describeContactTotal(contacts.total, hasFilters ? overallTotal : contacts.total, hasFilters)}
        actions={
          canWrite ? (
            <>
              <Button asChild variant="outline" className="cursor-pointer">
                <Link href="/contacts/import">
                  <Upload />
                  Importer des contacts
                </Link>
              </Button>
              <NewContactDialog stages={stages} />
            </>
          ) : null
        }
      />
      <ContactsView
        data={contacts}
        query={query}
        stages={stages}
        tags={tags}
        sources={sources}
        segments={segments}
        canWrite={canWrite}
        canConfigure={can(ctx.role, "configure")}
      />
    </div>
  );
}
