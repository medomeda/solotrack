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
  // Phase 3 (ADR 008) : ajoutés EN FIN de liste ; le CHECK `interactions_type_ck` est remplacé par la migration 0005.
  "email_clicked", // lot 2 (3.4) : une fois par contact et par Campagne
  "email_bounced", // rebond définitif : adresse injoignable
  "email_unsubscribed", // désinscription (lien, un clic de la messagerie ou plainte) : metadata.reason
  "email_resubscribed", // « Se réabonner » par le contact lui-même
  "consent_recorded", // consentement explicite enregistré (quiz, API, attestation) : metadata.method
  "sequence_entered", // lot 3 (3.1)
  "sequence_exited", // lot 3 (3.1)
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

/* -------------------------------------------------------------------------- */
/* Phase 3 — Envoi d'e-mails (ADR 008)                                        */
/* -------------------------------------------------------------------------- */

// Consentement marketing d'un contact. `unknown` = aucune preuve exploitable (défaut : import, saisie, ancien quiz) ;
// `granted` = consentement explicite tracé ; `withdrawn` = désinscription (lien, un clic, plainte).
export const CONSENT_STATUSES = ["unknown", "granted", "withdrawn"] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

// Origine d'un retrait de consentement. `complaint` : « Se réabonner » par le lien est refusé.
export const CONSENT_WITHDRAWN_REASONS = ["link", "one_click", "complaint"] as const;
export type ConsentWithdrawnReason = (typeof CONSENT_WITHDRAWN_REASONS)[number];

// État affiché et filtrable, CALCULÉ (jamais stocké) par `resolveMarketingState` : priorité désinscrit > injoignable > inconnu > valide.
export const MARKETING_STATES = ["valid", "unknown", "unsubscribed", "unreachable"] as const;
export type MarketingState = (typeof MARKETING_STATES)[number];

// Cycle de vie d'une Campagne. `scheduled` est réservé à « Programmer l'envoi » (coupable du lot 1) ; l'état
// « Envoyée avec échecs » est déduit (statut `sent` et au moins un message `failed`).
export const EMAIL_CAMPAIGN_STATUSES = ["draft", "scheduled", "sending", "sent", "cancelled"] as const;
export type EmailCampaignStatus = (typeof EMAIL_CAMPAIGN_STATUSES)[number];

// Un seul mode de ciblage par Campagne (PRD Phase 3 §5.1 bis)
export const EMAIL_TARGET_MODES = ["segment", "tags", "selection", "all"] as const;
export type EmailTargetMode = (typeof EMAIL_TARGET_MODES)[number];
export const EMAIL_TARGET_TAGS_MAX = 20;

// `sequence` (lot 3, ADR 009) : ajouté EN FIN pour ne pas réordonner le CHECK `email_messages_kind_ck`
export const EMAIL_MESSAGE_KINDS = ["campaign", "test", "sequence"] as const;
export type EmailMessageKind = (typeof EMAIL_MESSAGE_KINDS)[number];

// queued -> sending -> sent (accepté par le transport) -> delivered | bounced | complained (webhooks) ;
// failed (échec définitif) ; excluded (non éligible au lancement) ; skipped (non éligible à la relecture avant envoi) ;
// cancelled (annulé : Campagne annulée ou désinscription).
export const EMAIL_MESSAGE_STATUSES = [
  "queued",
  "sending",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
  "excluded",
  "skipped",
  "cancelled",
] as const;
export type EmailMessageStatus = (typeof EMAIL_MESSAGE_STATUSES)[number];

// Motif d'un message `excluded`, `skipped` ou `cancelled`
export const EMAIL_SKIP_REASONS = [
  "unknown_consent",
  "unsubscribed",
  "unreachable",
  "invalid_email",
  "campaign_cancelled",
  // Lot 3 (ADR 009), ajoutés EN FIN : e-mail de Séquence en retard de plus de 7 jours ; e-mail de Séquence supprimé
  "too_late",
  "step_removed",
] as const;
export type EmailSkipReason = (typeof EMAIL_SKIP_REASONS)[number];

// Transport effectivement utilisé pour CE message (le mode « liste d'autorisation » en mélange deux)
export const EMAIL_TRANSPORTS = ["simulated", "resend"] as const;
export type EmailTransportKind = (typeof EMAIL_TRANSPORTS)[number];

// Événements de webhook conservés (les autres types Resend sont acquittés puis ignorés)
export const EMAIL_EVENT_TYPES = ["delivered", "bounced", "complained", "failed", "clicked", "opened"] as const;
export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];

// Compteurs de plafond d'envoi : un par jour et un par mois civil de Paris
export const EMAIL_USAGE_KINDS = ["day", "month"] as const;
export type EmailUsageKind = (typeof EMAIL_USAGE_KINDS)[number];

export const EMAIL_SEND_MAX_ATTEMPTS = 3;
export const EMAIL_BATCH_MAX_SIZE = 100;
// Valeurs par défaut du workspace ; la plateforme les borne par EMAIL_DAILY_LIMIT_MAX / EMAIL_MONTHLY_LIMIT_MAX
export const EMAIL_DEFAULT_DAILY_LIMIT = 500;
export const EMAIL_DEFAULT_MONTHLY_LIMIT = 10_000;
export const EMAIL_SUBJECT_MAX_LENGTH = 200;
export const EMAIL_PREVIEW_MAX_LENGTH = 150;
export const EMAIL_CAMPAIGN_NAME_MAX_LENGTH = 120;
// Modèles (ADR 008 §18) : nom aux mêmes règles qu'une Campagne, au plus 100 par workspace
export const EMAIL_TEMPLATE_NAME_MAX_LENGTH = 120;
export const EMAIL_TEMPLATES_MAX = 100;
export const EMAIL_SENDER_NAME_MAX_LENGTH = 80;

/* -------------------------------------------------------------------------- */
/* Phase 3 — Séquences automatisées (ADR 009)                                 */
/* -------------------------------------------------------------------------- */

export const EMAIL_SEQUENCE_STATUSES = ["draft", "active", "paused"] as const;
export type EmailSequenceStatus = (typeof EMAIL_SEQUENCE_STATUSES)[number];

// Motif d'une Séquence en pause : par l'utilisateur, ou automatiquement (Étiquette ou quiz du déclencheur supprimé)
export const EMAIL_SEQUENCE_PAUSE_REASONS = ["manual", "trigger_deleted"] as const;
export type EmailSequencePauseReason = (typeof EMAIL_SEQUENCE_PAUSE_REASONS)[number];

export const EMAIL_SEQUENCE_TRIGGER_TYPES = ["tag_added", "quiz_completed"] as const;
export type EmailSequenceTriggerType = (typeof EMAIL_SEQUENCE_TRIGGER_TYPES)[number];

export const EMAIL_ENROLLMENT_STATUSES = ["active", "completed", "exited"] as const;
export type EmailEnrollmentStatus = (typeof EMAIL_ENROLLMENT_STATUSES)[number];

export const EMAIL_ENROLLMENT_EXIT_REASONS = [
  "unsubscribed",
  "unreachable",
  "unknown_consent",
  "invalid_email",
] as const;
export type EmailEnrollmentExitReason = (typeof EMAIL_ENROLLMENT_EXIT_REASONS)[number];

export const EMAIL_SEQUENCE_NAME_MAX_LENGTH = 120;
// Heure d'envoi, heure de Paris (ADR 009 §3)
export const EMAIL_SEQUENCE_SEND_HOUR_MIN = 6;
export const EMAIL_SEQUENCE_SEND_HOUR_MAX = 21;
export const EMAIL_SEQUENCE_SEND_HOUR_DEFAULT = 9;
export const EMAIL_SEQUENCE_DELAY_DAYS_MAX = 365;
export const EMAIL_SEQUENCE_STEPS_MAX = 20;
export const EMAIL_SEQUENCES_MAX = 50;
// Au-delà de ce retard, l'e-mail n'est pas envoyé (`too_late`) et le suivant est re-cadencé
export const EMAIL_SEQUENCE_MAX_LATENESS_DAYS = 7;
