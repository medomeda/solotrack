import { redirect } from "next/navigation";

import { Users } from "lucide-react";
import type { Metadata } from "next";

import { NewContactDialog } from "@/components/contacts/new-contact-dialog";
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
      <div className="space-y-4">
        <h1 className="font-semibold text-2xl">Contacts</h1>
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users />
            </EmptyMedia>
            <EmptyTitle>Aucun contact pour le moment</EmptyTitle>
            <EmptyDescription>
              {canWrite
                ? "Créez votre premier contact pour commencer à suivre vos prospects."
                : "Aucun contact n'a encore été ajouté à cet espace de travail."}
            </EmptyDescription>
          </EmptyHeader>
          {canWrite ? (
            <EmptyContent>
              <NewContactDialog stages={stages} />
            </EmptyContent>
          ) : null}
        </Empty>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-semibold text-2xl">Contacts</h1>
          <p className="text-muted-foreground text-sm">
            {contacts.total} {contacts.total > 1 ? "contacts" : "contact"}
          </p>
        </div>
        {canWrite ? <NewContactDialog stages={stages} /> : null}
      </div>
      <ContactsTable data={contacts} />
    </div>
  );
}
