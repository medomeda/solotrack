import type { ReactNode } from "react";

import { CalendarDays, Mail, MessageCircle, Phone } from "lucide-react";

import { ColorPill } from "@/components/color-pill";
import { ContactAvatar } from "@/components/contact-avatar";
import { Button } from "@/components/ui/button";
import { formatContactType, formatDate, getDisplayName, toWhatsAppNumber } from "@/lib/contact-format";
import type { ContactDetail } from "@/server/services/contact-types";

import { CopyButton } from "./copy-button";

type ContactHeaderProps = {
  contact: ContactDetail;
  /** Couleur de l'Étape (hexadécimal) ; absente = pastille neutre. */
  stageColor: string | null;
  /** Actions réservées à certains rôles (suppression pour l'admin). */
  actions?: ReactNode;
};

/** En-tête de la fiche : identité, Type, Étape, Étiquettes, coordonnées copiables, WhatsApp et suppression. */
export function ContactHeader({ contact, stageColor, actions }: ContactHeaderProps) {
  const displayName = getDisplayName(contact);
  const hasName = displayName !== contact.email;
  const whatsAppNumber = toWhatsAppNumber(contact.phone);

  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-4 sm:gap-5">
        <ContactAvatar contact={contact} size="lg" className="size-14 text-xl sm:size-16 sm:text-2xl" />
        <div className="min-w-0 space-y-3">
          <div className="space-y-2">
            <h1 className="break-words text-3xl leading-9">{displayName}</h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex h-[22px] items-center rounded-full border px-2 font-medium text-muted-foreground text-xs">
                {formatContactType(contact.type)}
              </span>
              {contact.stageName ? (
                stageColor ? (
                  <ColorPill color={stageColor}>{contact.stageName}</ColorPill>
                ) : (
                  <span className="inline-flex h-[22px] items-center rounded-full bg-muted px-2 font-medium text-xs">
                    {contact.stageName}
                  </span>
                )
              ) : null}
              {contact.tags.length > 0 ? (
                <ul className="contents" aria-label="Étiquettes">
                  {contact.tags.map((tag) => (
                    <li key={tag.id}>
                      <ColorPill color={tag.color}>{tag.name}</ColorPill>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <ul className="flex flex-col gap-x-5 gap-y-1 text-muted-foreground text-sm sm:flex-row sm:flex-wrap sm:items-center">
            {hasName ? (
              <li className="flex min-w-0 items-center gap-1.5">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                <span className="break-all">{contact.email}</span>
                <CopyButton value={contact.email} label="Copier l'adresse e-mail" successMessage="Adresse copiée" />
              </li>
            ) : null}
            {contact.phone ? (
              <li className="flex items-center gap-1.5">
                <Phone className="size-3.5 shrink-0" aria-hidden />
                <span>{contact.phone}</span>
                <CopyButton value={contact.phone} label="Copier le numéro de téléphone" successMessage="Numéro copié" />
              </li>
            ) : null}
            <li className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5 shrink-0" aria-hidden />
              <span>Contact depuis le {formatDate(contact.createdAt)}</span>
            </li>
          </ul>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {whatsAppNumber ? (
          <Button asChild variant="outline" className="cursor-pointer">
            <a href={`https://wa.me/${whatsAppNumber}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle />
              WhatsApp
              <span className="sr-only"> (s'ouvre dans un nouvel onglet)</span>
            </a>
          </Button>
        ) : null}
        {actions}
      </div>
    </header>
  );
}
