// Listes de valeurs : source unique pour Zod et pour les contraintes CHECK du schéma.
// Ajouter une valeur = modifier la liste ici + migrer le CHECK correspondant (/migrate-db).

export const CONTACT_TYPES = ["prospect", "client", "student"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export const SOURCE_TYPES = [
  "quiz",
  "form",
  "webinar",
  "challenge",
  "appointment",
  "manual_import",
  "manual_entry",
  "social_network",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

// Types d'interaction écrits dès la Phase 1
export const INTERACTION_TYPES_PHASE_1 = [
  "contact_created",
  "stage_changed",
  "note",
  // Étiquette ajoutée / retirée : metadata { tagId, tagName } (ADR 003)
  "tag_added",
  "tag_removed",
] as const;

// Types réservés aux phases futures : autorisés par le CHECK, jamais écrits en Phase 1
export const INTERACTION_TYPES_RESERVED = [
  "email_sent",
  "appointment_booked",
  "purchase",
  "quiz_completed",
  "call",
] as const;

export const INTERACTION_TYPES = [...INTERACTION_TYPES_PHASE_1, ...INTERACTION_TYPES_RESERVED] as const;
export type InteractionType = (typeof INTERACTION_TYPES)[number];

// Rôles du workspace (contrôle d'accès du plugin organization de BetterAuth)
export const WORKSPACE_ROLES = ["admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

// Couleur hexadécimale #RRGGBB (étapes et étiquettes)
export const HEX_COLOR_REGEX = "^#[0-9a-fA-F]{6}$";
