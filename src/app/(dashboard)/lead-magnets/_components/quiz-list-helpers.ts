import type { QuizListFilter } from "@/server/schemas/quizzes";

/** Filtres de la liste, dans l'ordre d'affichage ; `active` (défaut) = tout sauf les quiz archivés. */
export const QUIZ_FILTERS: readonly { value: QuizListFilter; label: string }[] = [
  { value: "active", label: "En cours" },
  { value: "draft", label: "Brouillons" },
  { value: "published", label: "Publiés" },
  { value: "archived", label: "Archivés" },
  { value: "all", label: "Tous" },
];

/** Lecture tolérante du paramètre `?statut=` : valeur inconnue = filtre par défaut. */
export function parseQuizFilter(value: string | string[] | undefined): QuizListFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return QUIZ_FILTERS.find((filter) => filter.value === raw)?.value ?? "active";
}

export function quizFilterHref(filter: QuizListFilter): string {
  return filter === "active" ? "/lead-magnets" : `/lead-magnets?statut=${filter}`;
}

const numberFormat = new Intl.NumberFormat("fr-FR");

export function formatCount(value: number): string {
  return numberFormat.format(value);
}

/** « 1 quiz terminé », « 3 quiz terminés » (quiz est invariable). */
export function completedLabel(count: number): string {
  return `${formatCount(count)} ${count > 1 ? "terminés" : "terminé"}`;
}

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Paris",
});

export function formatShortDate(date: Date): string {
  return dateFormat.format(date);
}

/** Texte de la confirmation de suppression : l'impact chiffré, puis ce qui est conservé (PRD §2.4, ADR 005 §6). */
export function describeDeletionImpact(impact: {
  completed: number;
  captured: number;
  started: number;
  visits: number;
  pausedSequences?: number;
}): string {
  // « dont N avec un contact capturé » seulement s'il y a des terminés (sinon la précision n'apporte rien)
  const captured = impact.completed > 0 ? ` (dont ${formatCount(impact.captured)} avec un contact capturé)` : "";
  const parts = [
    `${formatCount(impact.completed)} quiz ${impact.completed > 1 ? "terminés" : "terminé"}${captured}`,
    `${formatCount(impact.started)} ${impact.started > 1 ? "démarrages" : "démarrage"}`,
    `${formatCount(impact.visits)} ${impact.visits > 1 ? "visites" : "visite"}`,
  ];
  const paused = impact.pausedSequences ?? 0;
  const sequences =
    paused > 0
      ? ` ${formatCount(paused)} ${paused > 1 ? "Séquences déclenchées par ce quiz seront mises en pause" : "Séquence déclenchée par ce quiz sera mise en pause"}.`
      : "";
  return `Cette action est définitive : ${parts.join(", ")} et toutes les versions publiées seront perdus. Les contacts, leurs Étiquettes et leurs Activités sont conservés.${sequences}`;
}

/** Titre affiché d'un quiz dont le titre est encore vide (brouillon). */
export function quizDisplayTitle(title: string): string {
  return title.trim() === "" ? "Quiz sans titre" : title;
}
