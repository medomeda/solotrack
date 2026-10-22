import type { ContactType } from "@/db/constants";

/** Libellés officiels de l'interface (PRD Phase 1 §2) : jamais d'identifiant technique affiché. */
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  prospect: "Prospect",
  client: "Client",
  student: "Élève",
};
