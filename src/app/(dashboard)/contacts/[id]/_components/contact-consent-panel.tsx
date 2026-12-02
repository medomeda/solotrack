import { MarketingStateBadge } from "@/components/emails/marketing-state-badge";
import { Panel } from "@/components/panel";
import type { ConsentWithdrawnReason } from "@/db/constants";
import { formatDate } from "@/lib/contact-format";
import type { ContactConsent } from "@/server/services/contact-types";

import { FieldRow } from "./field-row";

const WITHDRAWN_LABELS: Record<ConsentWithdrawnReason, string> = {
  link: "Lien de désinscription d'un e-mail",
  one_click: "Désinscription en un clic depuis la messagerie",
  complaint: "Plainte pour spam",
};

/** Bloc « Consentement » de la fiche, en lecture : seule une attestation ou le contact lui-même le modifie. */
export function ContactConsentPanel({ consent }: { consent: ContactConsent }) {
  return (
    <Panel title="Consentement" description="Accord pour recevoir vos e-mails marketing">
      <div className="space-y-3">
        <FieldRow label="État">
          <span className="flex min-h-8 items-center">
            <MarketingStateBadge state={consent.state} />
          </span>
        </FieldRow>
        {consent.consentAt ? (
          <FieldRow label="Donné le">
            <span className="block min-h-8 py-1.5 text-sm">{formatDate(consent.consentAt)}</span>
          </FieldRow>
        ) : null}
        {consent.source ? (
          <FieldRow label="Source">
            <span className="block min-h-8 py-1.5 text-sm">{consent.source}</span>
          </FieldRow>
        ) : null}
        {consent.textVersion !== null ? (
          <FieldRow label="Texte">
            <span className="block min-h-8 py-1.5 text-sm">Version {consent.textVersion}</span>
          </FieldRow>
        ) : null}
        {consent.withdrawnAt ? (
          <FieldRow label="Retrait">
            <span className="block min-h-8 py-1.5 text-sm">
              {formatDate(consent.withdrawnAt)}
              {consent.withdrawnReason ? ` · ${WITHDRAWN_LABELS[consent.withdrawnReason]}` : ""}
            </span>
          </FieldRow>
        ) : null}
        {consent.unreachableAt ? (
          <FieldRow label="Adresse">
            <span className="block min-h-8 py-1.5 text-sm">
              Injoignable depuis le {formatDate(consent.unreachableAt)}
            </span>
          </FieldRow>
        ) : null}
        {consent.state === "unknown" ? (
          <p className="text-muted-foreground text-xs">
            Aucun consentement tracé : ce contact ne reçoit aucune campagne.
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
