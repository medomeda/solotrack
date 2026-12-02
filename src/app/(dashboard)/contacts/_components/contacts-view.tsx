"use client";

import { useCallback, useTransition } from "react";

import { useRouter } from "next/navigation";

import { type ContactListQuery, hasActiveContactFilters } from "@/server/schemas/contact-filters";
import type { SegmentSummary } from "@/server/schemas/segments";
import type { ContactListPage, SourceOption, StageOption, TagOption } from "@/server/services/contact-types";

import { clearFilters, contactsHref } from "./contact-list-helpers";
import { ContactsTable } from "./contacts-table";
import { ContactsToolbar } from "./contacts-toolbar";

type ContactsViewProps = {
  data: ContactListPage;
  query: ContactListQuery;
  stages: StageOption[];
  tags: TagOption[];
  sources: SourceOption[];
  segments: SegmentSummary[];
  canWrite: boolean;
  canConfigure: boolean;
};

/** Barre d'outils + tableau : toute modification reconstruit la requête et met à jour l'adresse (lien partageable). */
export function ContactsView({
  data,
  query,
  stages,
  tags,
  sources,
  segments,
  canWrite,
  canConfigure,
}: ContactsViewProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();

  const onQueryChange = useCallback(
    (next: ContactListQuery, mode: "push" | "replace" = "push") => {
      startTransition(() => {
        const href = contactsHref(next);
        if (mode === "replace") router.replace(href, { scroll: false });
        else router.push(href, { scroll: false });
      });
    },
    [router],
  );

  const hasFilters = hasActiveContactFilters(query);

  return (
    <div className="space-y-4">
      <ContactsToolbar
        query={query}
        stages={stages}
        tags={tags}
        sources={sources}
        segments={segments}
        canConfigure={canConfigure}
        onQueryChange={onQueryChange}
      />
      {/* La clé vide la sélection dès que la page, le tri ou les filtres changent */}
      <ContactsTable
        key={contactsHref(query)}
        data={data}
        query={query}
        hasFilters={hasFilters}
        stages={stages}
        tags={tags}
        canWrite={canWrite}
        canConfigure={canConfigure}
        isNavigating={isNavigating}
        onQueryChange={onQueryChange}
        onResetFilters={() => onQueryChange(clearFilters(query))}
      />
    </div>
  );
}
