import type { ReactNode } from "react";

import { Mail, Phone } from "lucide-react";

import { ContactAvatar } from "@/components/contact-avatar";
import { Button } from "@/components/ui/button";
import { getDisplayName } from "@/lib/contact-format";
import type { ContactDetail } from "@/server/services/contact-types";

/** En-tête de la fiche : avatar, nom, coordonnées principales et actions rapides (écrire, appeler). */
export function ContactHeader({ contact, actions }: { contact: ContactDetail; actions?: ReactNode }) {
  const displayName = getDisplayName(contact);
  const hasName = displayName !== contact.email;

  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 items-center gap-4">
        <ContactAvatar contact={contact} size="lg" />
        <div className="min-w-0 space-y-1">
          <h1 className="break-words font-semibold text-3xl leading-9">{displayName}</h1>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-sm">
            {hasName ? <span className="break-all">{contact.email}</span> : null}
            {contact.phone ? <span>{contact.phone}</span> : null}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="cursor-pointer">
          <a href={`mailto:${contact.email}`}>
            <Mail />
            Écrire
          </a>
        </Button>
        {contact.phone ? (
          <Button asChild variant="outline" className="cursor-pointer">
            <a href={`tel:${contact.phone.replace(/\s/g, "")}`}>
              <Phone />
              Appeler
            </a>
          </Button>
        ) : null}
        {actions}
      </div>
    </header>
  );
}
