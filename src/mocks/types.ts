/** Teintes de pastille : mêmes noms que les jetons `--tag-*` du thème (design system §3). */
export type TagColor = "brique" | "orange" | "ocre" | "olive" | "menthe" | "ardoise" | "bleu" | "prune";

export type MockStage = "Nouveau" | "Contacté" | "Qualifié" | "Client" | "Élève actif";

export type MockContactType = "Prospect" | "Client" | "Élève";

export type MockTag = { readonly name: string; readonly color: TagColor };

export type MockContact = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly type: MockContactType;
  readonly stage: MockStage;
  readonly tags: readonly MockTag[];
  readonly origin: string;
  readonly score: number;
  /** Libellé relatif déjà formaté (les maquettes ne dépendent pas de l'horloge). */
  readonly lastActivity: string;
};
