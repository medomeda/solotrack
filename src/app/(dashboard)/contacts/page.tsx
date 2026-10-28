import Link from "next/link";
import { redirect } from "next/navigation";

import { Upload, Users } from "lucide-react";
import type { Metadata } from "next";

import { NewContactDialog } from "@/components/contacts/new-contact-dialog";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { parsePageParam } from "@/server/schemas/contacts";
import { listContacts } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { listStageOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { ContactsTable } from "./_components/contacts-table";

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

  const { page } = await searchParams;
  const canWrite = can(ctx.role, "write");
  const [contacts, stages] = await Promise.all([
    listContacts(ctx, parsePageParam(page)),
    canWrite ? listStageOptions(ctx) : Promise.resolve([]),
  ]);

  if (contacts.total === 0) {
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
        description={`${contacts.total} ${contacts.total > 1 ? "contacts" : "contact"}`}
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
      <ContactsTable data={contacts} />
    </div>
  );
}
