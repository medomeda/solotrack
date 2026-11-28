import Link from "next/link";

import { ContactAvatar } from "@/components/contact-avatar";
import { formatDate, getDisplayName } from "@/lib/contact-format";
import type { DashboardRecentContact } from "@/server/services/dashboard";

/** Derniers contacts créés, chacun ouvrant sa fiche. */
export function RecentContacts({ contacts }: { contacts: DashboardRecentContact[] }) {
  return (
    <ul className="-mx-2 space-y-0.5" aria-label="Derniers contacts créés">
      {contacts.map((contact) => {
        const name = getDisplayName(contact);
        return (
          <li key={contact.id}>
            <Link
              href={`/contacts/${contact.id}`}
              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ContactAvatar contact={contact} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-sm">{name}</span>
                <span className="block truncate text-muted-foreground text-xs">
                  {contact.stageName ?? "Sans étape"}
                  {name !== contact.email ? ` · ${contact.email}` : null}
                </span>
              </span>
              <span className="shrink-0 text-muted-foreground text-xs">{formatDate(contact.createdAt)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
