const numberFormat = new Intl.NumberFormat("fr-FR");
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

export function formatCount(value: number): string {
  return numberFormat.format(value);
}

/** Part entre 0 et 1 en pourcentage entier français (« 42 % ») ; arrondi au plus proche. */
export function formatRate(rate: number): string {
  const safe = Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : 0;
  return `${Math.round(safe * 100)} %`;
}

export type FunnelStep = { label: string; value: number; ofPrevious: number | null };

/** Entonnoir Visites → Démarrages → Quiz terminés → Contacts capturés, avec la part conservée d'une étape à l'autre. */
export function buildFunnel(stats: {
  visits: number;
  starts: number;
  completions: number;
  captures: number;
}): FunnelStep[] {
  const steps = [
    { label: "Visites", value: stats.visits },
    { label: "Démarrages", value: stats.starts },
    { label: "Quiz terminés", value: stats.completions },
    { label: "Contacts capturés", value: stats.captures },
  ];
  return steps.map((step, index) => {
    const previous = steps[index - 1]?.value;
    if (previous === undefined) return { ...step, ofPrevious: null };
    return { ...step, ofPrevious: previous > 0 ? step.value / previous : 0 };
  });
}

/** Origine du trafic : « visites · 2 terminés · 1 capturé » (le nombre de visites est affiché à part). */
export function describeTrafficRow(row: { visits: number; completions: number; captures: number }): string {
  return [
    row.visits > 1 ? "visites" : "visite",
    `${formatCount(row.completions)} ${row.completions > 1 ? "terminés" : "terminé"}`,
    `${formatCount(row.captures)} ${row.captures > 1 ? "capturés" : "capturé"}`,
  ].join(" · ");
}

/** « Depuis le 3 novembre 2026 » (première publication) ou « Depuis la création » (jamais publié). */
export function describeStatsPeriod(from: Date | null): string {
  return from ? `Depuis le ${dateFormat.format(from)}` : "Depuis la création du quiz";
}

/** Aucune visite ni démarrage : rien à montrer encore. */
export function isStatsEmpty(stats: { visits: number; starts: number; completions: number }): boolean {
  return stats.visits === 0 && stats.starts === 0 && stats.completions === 0;
}
