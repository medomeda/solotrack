/**
 * Période du tableau de bord, portée par l'adresse : `?periode=7j|30j|12m|tout|perso&du=AAAA-MM-JJ&au=AAAA-MM-JJ`.
 * Toutes les dates sont des jours civils de Paris, bornes incluses. Une valeur illisible retombe sur 30 jours.
 * « Tout » part du premier contact de la base et n'a pas de période précédente.
 */

export const DASHBOARD_PERIOD_PRESETS = ["7j", "30j", "12m", "tout"] as const;
export type DashboardPeriodPreset = (typeof DASHBOARD_PERIOD_PRESETS)[number];
export type DashboardPeriodKind = DashboardPeriodPreset | "perso";

export const DEFAULT_DASHBOARD_PERIOD: DashboardPeriodPreset = "30j";

/** Durée maximale d'une période personnalisée, en jours (3 ans). */
export const DASHBOARD_CUSTOM_MAX_DAYS = 1096;

export const DASHBOARD_PERIOD_LABELS: Record<DashboardPeriodKind, string> = {
  "7j": "7 jours",
  "30j": "30 jours",
  "12m": "12 mois",
  tout: "Tout",
  perso: "Personnalisé",
};

const PRESET_DAYS: Record<Exclude<DashboardPeriodPreset, "tout">, number> = { "7j": 7, "30j": 30, "12m": 365 };

/** Pas du graphique des nouveaux contacts. */
export type DashboardGranularity = "day" | "week" | "month" | "year";

export type DashboardPeriod = {
  kind: DashboardPeriodKind;
  /** Premier et dernier jour inclus. */
  from: string;
  to: string;
  /** Période précédente de même durée, juste avant (sans objet pour « Tout » : voir `hasPrevious`). */
  previousFrom: string;
  previousTo: string;
  hasPrevious: boolean;
  days: number;
  granularity: DashboardGranularity;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function toUtc(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00.000Z`);
}

function fromUtc(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** Décale un jour civil de `days` jours. */
export function addDays(isoDate: string, days: number): string {
  return fromUtc(toUtc(isoDate) + days * DAY_MS);
}

/** Vrai pour une date AAAA-MM-JJ qui existe au calendrier (refuse 2026-02-30). */
export function isValidIsoDate(value: string): boolean {
  return ISO_DATE.test(value) && fromUtc(toUtc(value)) === value;
}

/** Jour civil courant à Paris, au format AAAA-MM-JJ. */
export function todayInParis(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(now);
}

function granularityFor(days: number): DashboardGranularity {
  if (days <= 31) return "day";
  if (days <= 120) return "week";
  if (days <= DASHBOARD_CUSTOM_MAX_DAYS) return "month";
  return "year";
}

function build(kind: DashboardPeriodKind, from: string, to: string): DashboardPeriod {
  const days = Math.round((toUtc(to) - toUtc(from)) / DAY_MS) + 1;
  return {
    kind,
    from,
    to,
    previousFrom: addDays(from, -days),
    previousTo: addDays(from, -1),
    hasPrevious: kind !== "tout",
    days,
    granularity: granularityFor(days),
  };
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * @param firstDay jour civil (Paris) du premier contact de la base, point de départ de « Tout » ; null si la base est vide.
 */
export function parseDashboardPeriod(
  params: Record<string, string | string[] | undefined>,
  today: string = todayInParis(),
  firstDay: string | null = null,
): DashboardPeriod {
  const kind = firstValue(params.periode);

  if (kind === "perso") {
    const from = firstValue(params.du) ?? "";
    const rawTo = firstValue(params.au) ?? "";
    if (isValidIsoDate(from) && isValidIsoDate(rawTo)) {
      // Une fin dans le futur est ramenée à aujourd'hui
      const to = rawTo > today ? today : rawTo;
      const days = Math.round((toUtc(to) - toUtc(from)) / DAY_MS) + 1;
      if (from <= to && days <= DASHBOARD_CUSTOM_MAX_DAYS) return build("perso", from, to);
    }
  }

  const preset = (DASHBOARD_PERIOD_PRESETS as readonly string[]).includes(kind ?? "")
    ? (kind as DashboardPeriodPreset)
    : DEFAULT_DASHBOARD_PERIOD;
  if (preset === "tout") {
    const from = firstDay && isValidIsoDate(firstDay) && firstDay < today ? firstDay : today;
    return build("tout", from, today);
  }
  return build(preset, addDays(today, -(PRESET_DAYS[preset] - 1)), today);
}

/** Paramètres d'adresse d'une période ; la période par défaut n'écrit rien. */
export function serializeDashboardPeriod(period: Pick<DashboardPeriod, "kind" | "from" | "to">): URLSearchParams {
  const params = new URLSearchParams();
  if (period.kind === "perso") {
    params.set("periode", "perso");
    params.set("du", period.from);
    params.set("au", period.to);
  } else if (period.kind !== DEFAULT_DASHBOARD_PERIOD) {
    params.set("periode", period.kind);
  }
  return params;
}

/** Une barre du graphique : premier jour couvert, dernier jour couvert, effectif. */
export type DashboardTimelineBucket = { start: string; end: string; count: number };

/**
 * Regroupe des effectifs par jour en barres selon le pas de la période : un jour, sept jours (comptés depuis le début
 * de la période), un mois civil ou une année civile. Les jours absents comptent zéro ; la première et la dernière barre peuvent être partielles.
 */
export function buildDashboardTimeline(
  period: Pick<DashboardPeriod, "from" | "to" | "granularity">,
  countsByDay: ReadonlyMap<string, number>,
): DashboardTimelineBucket[] {
  const buckets: DashboardTimelineBucket[] = [];
  let start = period.from;
  while (start <= period.to) {
    let end: string;
    if (period.granularity === "day") end = start;
    else if (period.granularity === "week") end = addDays(start, 6);
    else if (period.granularity === "year") end = `${start.slice(0, 4)}-12-31`;
    else {
      const [year, month] = start.split("-").map(Number) as [number, number];
      end = fromUtc(Date.UTC(year, month, 1) - DAY_MS);
    }
    if (end > period.to) end = period.to;

    let count = 0;
    for (let day = start; day <= end; day = addDays(day, 1)) count += countsByDay.get(day) ?? 0;
    buckets.push({ start, end, count });
    start = addDays(end, 1);
  }
  return buckets;
}
