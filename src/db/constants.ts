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

// Types réservés aux phases futures : autorisés par le CHECK, jamais écrits en Phase 1.
// `quiz_completed` est écrit à partir de la Phase 2 (épic 2.1, ADR 004) : il reste dans cette liste pour ne pas
// changer l'ordre de INTERACTION_TYPES, donc le texte du CHECK `interactions_type_ck` (aucune migration du CHECK).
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

/* -------------------------------------------------------------------------- */
/* Phase 2 — Quiz (ADR 004)                                                   */
/* -------------------------------------------------------------------------- */

// Dépublier ramène à `draft` (le quiz garde ses versions) ; restaurer un quiz archivé aussi.
export const QUIZ_STATUSES = ["draft", "published", "archived"] as const;
export type QuizStatus = (typeof QUIZ_STATUSES)[number];

// Participation : créée au premier choix de réponse (`started`), terminée à la soumission avec e-mail (`completed`)
export const QUIZ_SUBMISSION_STATUSES = ["started", "completed"] as const;
export type QuizSubmissionStatus = (typeof QUIZ_SUBMISSION_STATUSES)[number];

// Adresse publique /q/[slug] : minuscules, chiffres et tirets simples, 3 à 80 caractères, unique sur toute la plateforme
export const QUIZ_SLUG_REGEX = "^[a-z0-9]+(-[a-z0-9]+)*$";
export const QUIZ_SLUG_MIN_LENGTH = 3;
export const QUIZ_SLUG_MAX_LENGTH = 80;
export const QUIZ_TITLE_MAX_LENGTH = 120;

// Identifiant de session anonyme de la page publique (aléatoire, par onglet, jamais lié à la personne)
export const PUBLIC_SESSION_ID_REGEX = "^[A-Za-z0-9_-]{16,64}$";
// Paramètres UTM et hôte du référent : longueur bornée (filet de sécurité derrière Zod)
export const TRAFFIC_FIELD_MAX_LENGTH = 100;

// Canaux d'arrivée (ADR 007) : liste fermée, calculée par `resolveChannel` (`src/lib/channel.ts`), jamais saisie.
// Valeurs stockées dans `contacts.acquisition_channel` (CHECK) ; « Non attribué » = NULL, jamais stocké.
export const ACQUISITION_CHANNELS = [
  "facebook",
  "instagram",
  "whatsapp",
  "email",
  "linkedin",
  "youtube",
  "tiktok",
  "search",
  "referral",
  "website",
  "other",
  "direct",
] as const;
export type AcquisitionChannel = (typeof ACQUISITION_CHANNELS)[number];

// Profil de marque : couleur principale parmi les 8 teintes de la palette (clés des jetons `--tag-<clé>-dot`,
// voir src/lib/tag-palette.ts ; PRD Phase 2 §2.8 point 2)
export const BRAND_COLORS = ["brique", "orange", "ocre", "olive", "menthe", "ardoise", "bleu", "prune"] as const;
export type BrandColor = (typeof BRAND_COLORS)[number];

// Logo stocké en base (ADR 004) : formats matriciels seulement (pas de SVG, qui peut porter du script), 256 Kio au plus
export const BRAND_LOGO_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type BrandLogoMimeType = (typeof BRAND_LOGO_MIME_TYPES)[number];
export const BRAND_LOGO_MAX_BYTES = 262_144;
export const BRAND_DISPLAY_NAME_MAX_LENGTH = 80;
