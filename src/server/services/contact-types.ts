import type { AcquisitionChannel, ConsentWithdrawnReason, ContactType, MarketingState } from "@/db/constants";

/**
 * Formes de données échangées entre les services, les Server Actions et les écrans du domaine « contacts ».
 * Contrat figé : toute modification doit être répercutée sur les trois côtés (services, écrans, tests).
 * Seules des données du workspace courant y transitent ; aucune donnée sensible d'authentification.
 */

export type StageOption = { id: string; name: string; color: string; position: number };
export type SourceOption = { id: string; name: string };
export type TagOption = { id: string; name: string; color: string };

/** Étiquette et nombre de contacts qui la portent (écran Paramètres > Étiquettes). */
export type TagWithCount = TagOption & { contactCount: number };

/** Résultat d'une action groupée : `affected` réellement modifiés, `skipped` déjà à jour. */
/** `enrolled` (ajout d'Étiquette) : inscriptions aux Séquences créées par l'action. */
export type BulkResult = { affected: number; skipped: number; enrolled?: number };

/** Étape et nombre de contacts qui y sont rattachés (écran de configuration des étapes). */
export type StageWithCount = StageOption & { contactCount: number };

/** Carte du Parcours commercial : seuls les champs utiles à la carte transitent. */
export type KanbanContact = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  /** Repli d'affichage quand le contact n'a pas encore de nom. */
  email: string;
  /** Nom de l'Origine, null si aucune. */
  sourceName: string | null;
  tags: TagOption[];
};

/** Colonne du Parcours commercial : l'étape, le total réel et au plus `KANBAN_COLUMN_LIMIT` cartes. */
export type KanbanColumn = {
  stage: StageOption;
  total: number;
  contacts: KanbanContact[];
};

/** Ligne de la Liste. */
export type ContactListItem = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  type: ContactType;
  /** Nom de l'Origine (ex. « Saisie manuelle »), null si aucune. */
  sourceName: string | null;
  stageName: string | null;
  stageColor: string | null;
  tags: TagOption[];
  createdAt: Date;
};

export type ContactListPage = {
  items: ContactListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

/** Fiche complète. */
export type ContactDetail = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  type: ContactType;
  leadScore: number;
  notes: string | null;
  /** Origine : lecture seule, définie à la création. */
  sourceName: string | null;
  pipelineStageId: string | null;
  stageName: string | null;
  tags: TagOption[];
  createdAt: Date;
  updatedAt: Date;
  /** Premier canal (ADR 007), lecture seule, figé à la création par une capture ; null = « Non attribué ». */
  acquisition: { channel: AcquisitionChannel; campaign: string | null; isDeclared: boolean } | null;
  /** Consentement marketing (ADR 008) : état calculé et preuve ; l'historique est le fil d'Activités. */
  consent: ContactConsent;
};

/** Bloc « Consentement » de la fiche. `state` = `resolveMarketingState` ; seule l'attestation ou le contact le modifie. */
export type ContactConsent = {
  state: MarketingState;
  /** Date et source de la preuve (peuvent exister sans que l'état soit « valide » : ancien texte de quiz). */
  consentAt: Date | null;
  source: string | null;
  textVersion: number | null;
  /** Désinscription : date et origine (`link`, `one_click`, `complaint`). */
  withdrawnAt: Date | null;
  withdrawnReason: ConsentWithdrawnReason | null;
  /** Rebond définitif. */
  unreachableAt: Date | null;
};

/** Activité du fil d'un contact. `type` reste un texte : un type inconnu (futur module) doit dégrader proprement à l'affichage. */
export type ContactActivity = {
  id: string;
  type: string;
  /** Texte de la note (type `note`), null sinon. */
  content: string | null;
  metadata: Record<string, unknown> | null;
  /** Nom de l'auteur ; null pour une action système (import, API) ou un auteur supprimé. */
  authorName: string | null;
  /** Date ISO 8601. */
  createdAt: string;
};

/** Page du fil : `nextCursor` est null quand il n'y a plus rien à charger. */
export type ContactActivityPage = { items: ContactActivity[]; nextCursor: string | null };
