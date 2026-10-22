import type { ContactType } from "@/db/constants";

/**
 * Formes de données échangées entre les services, les Server Actions et les écrans du domaine « contacts ».
 * Contrat figé : toute modification doit être répercutée sur les trois côtés (services, écrans, tests).
 * Seules des données du workspace courant y transitent ; aucune donnée sensible d'authentification.
 */

export type StageOption = { id: string; name: string; color: string; position: number };
export type TagOption = { id: string; name: string; color: string };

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
};
