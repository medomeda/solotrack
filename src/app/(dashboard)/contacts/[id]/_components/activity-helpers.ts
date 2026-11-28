import type { ContactActivity } from "@/server/services/contact-types";

/** Fuseau fixe : même découpage des jours côté serveur et côté navigateur. */
const TIME_ZONE = "Europe/Paris";

/** Famille visuelle d'une Activité : choisit l'icône et le ton dans `activity-feed.tsx`. */
export type ActivityFamily =
  | "creation"
  | "stage"
  | "tag"
  | "note"
  | "session"
  | "email"
  | "appointment"
  | "purchase"
  | "quiz"
  | "call"
  | "unknown";

/** Description affichable d'une Activité, calculée à partir de son type et de sa metadata. */
export type ActivityView = {
  family: ActivityFamily;
  /** Phrase complète, utilisée comme équivalent texte (ex. « Étape : Nouveau → Contacté »). */
  label: string;
  /** Début de la phrase, avant la valeur mise en évidence (ex. « Étape : »). */
  prefix: string;
  /** Valeurs mises en évidence (noms d'étape ou d'étiquette) ; deux valeurs = transition. */
  values: string[];
  /** Précision secondaire (ex. origine d'un contact créé, objet d'un e-mail). */
  detail: string | null;
  /** Texte libre de la note, affiché dans un encadré. */
  body: string | null;
};

function readString(metadata: ContactActivity["metadata"], key: string): string | null {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

const ORIGIN_LABELS: Record<string, string> = {
  manual: "Saisie manuelle",
  api: "Via l'API",
  import: "Via un import",
};

export function describeActivity(activity: ContactActivity): ActivityView {
  const base: ActivityView = {
    family: "unknown",
    label: "Activité",
    prefix: "Activité",
    values: [],
    detail: null,
    body: null,
  };
  const { metadata } = activity;

  switch (activity.type) {
    case "contact_created": {
      const origin = readString(metadata, "origin");
      return {
        ...base,
        family: "creation",
        label: "Contact créé",
        prefix: "Contact créé",
        detail: origin ? (ORIGIN_LABELS[origin] ?? null) : null,
      };
    }
    case "stage_changed": {
      const from = readString(metadata, "fromStageName");
      const to = readString(metadata, "toStageName");
      const values = [from, to].filter((name): name is string => name !== null);
      if (values.length === 0) return { ...base, family: "stage", label: "Étape modifiée", prefix: "Étape modifiée" };
      return { ...base, family: "stage", label: `Étape : ${values.join(" → ")}`, prefix: "Étape :", values };
    }
    case "tag_added":
    case "tag_removed": {
      const isAdded = activity.type === "tag_added";
      const prefix = isAdded ? "Étiquette ajoutée :" : "Étiquette retirée :";
      const name = readString(metadata, "tagName");
      if (!name) return { ...base, family: "tag", label: prefix.replace(" :", ""), prefix: prefix.replace(" :", "") };
      return { ...base, family: "tag", label: `${prefix} ${name}`, prefix, values: [name] };
    }
    case "note": {
      const body = activity.content?.trim() || null;
      if (readString(metadata, "kind") === "session") {
        return { ...base, family: "session", label: "Note de séance", prefix: "Note de séance", body };
      }
      return { ...base, family: "note", label: "Note", prefix: "Note", body };
    }
    case "email_sent":
      return {
        ...base,
        family: "email",
        label: "E-mail envoyé",
        prefix: "E-mail envoyé",
        detail: readString(metadata, "subject"),
      };
    case "appointment_booked":
      return { ...base, family: "appointment", label: "Rendez-vous pris", prefix: "Rendez-vous pris" };
    case "purchase":
      return { ...base, family: "purchase", label: "Achat", prefix: "Achat" };
    case "quiz_completed":
      return { ...base, family: "quiz", label: "Quiz complété", prefix: "Quiz complété" };
    case "call":
      return { ...base, family: "call", label: "Appel", prefix: "Appel", body: activity.content?.trim() || null };
    default:
      return base;
  }
}

/* -------------------------------------------------------------------------- */
/* Dates                                                                      */
/* -------------------------------------------------------------------------- */

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const longDayFormatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const fullDateFormatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  dateStyle: "full",
  timeStyle: "short",
});
const timeFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const relativeFormatter = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });

/** Jour calendaire (AAAA-MM-JJ) dans le fuseau du produit. */
export function getDayKey(date: Date): string {
  return dayKeyFormatter.format(date);
}

function shiftDayKey(key: string, days: number): string {
  const shifted = new Date(`${key}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** « Aujourd'hui », « Hier », sinon date longue (« Mercredi 21 octobre 2026 »). */
export function formatDayLabel(dayKey: string, now: Date): string {
  const today = getDayKey(now);
  if (dayKey === today) return "Aujourd'hui";
  if (dayKey === shiftDayKey(today, -1)) return "Hier";
  return capitalize(longDayFormatter.format(new Date(`${dayKey}T12:00:00Z`)));
}

export type ActivityDayGroup = { key: string; label: string; items: ContactActivity[] };

/** Regroupe par jour en conservant l'ordre reçu (déjà trié du plus récent au plus ancien). */
export function groupActivitiesByDay(activities: ContactActivity[], now: Date): ActivityDayGroup[] {
  const groups: ActivityDayGroup[] = [];
  for (const activity of activities) {
    const key = getDayKey(new Date(activity.createdAt));
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(activity);
    else groups.push({ key, label: formatDayLabel(key, now), items: [activity] });
  }
  return groups;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** « à l'instant », « il y a 5 minutes », « hier », « il y a 3 semaines »… */
export function formatRelativeTime(date: Date, now: Date): string {
  const diff = now.getTime() - date.getTime();
  if (diff < MINUTE) return "à l'instant";
  if (diff < HOUR) return relativeFormatter.format(-Math.floor(diff / MINUTE), "minute");
  if (diff < DAY) return relativeFormatter.format(-Math.floor(diff / HOUR), "hour");
  if (diff < 7 * DAY) return relativeFormatter.format(-Math.floor(diff / DAY), "day");
  if (diff < 30 * DAY) return relativeFormatter.format(-Math.floor(diff / (7 * DAY)), "week");
  if (diff < 365 * DAY) return relativeFormatter.format(-Math.floor(diff / (30 * DAY)), "month");
  return relativeFormatter.format(-Math.floor(diff / (365 * DAY)), "year");
}

/** Date complète pour l'infobulle : « jeudi 29 octobre 2026 à 10:32 ». */
export function formatFullDate(date: Date): string {
  return fullDateFormatter.format(date);
}

export function formatTime(date: Date): string {
  return timeFormatter.format(date);
}

/** Fusionne deux listes d'Activités (sans doublon d'identifiant), du plus récent au plus ancien. */
export function mergeActivities(current: ContactActivity[], incoming: ContactActivity[]): ContactActivity[] {
  const byId = new Map<string, ContactActivity>();
  for (const activity of [...current, ...incoming]) byId.set(activity.id, activity);
  return [...byId.values()].sort((left, right) => {
    if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
    return left.id < right.id ? 1 : -1;
  });
}

/** Une note est repliée au-delà de ce seuil (caractères ou lignes). */
const COLLAPSE_CHARS = 360;
const COLLAPSE_LINES = 6;

export function isLongText(text: string): boolean {
  return text.length > COLLAPSE_CHARS || text.split("\n").length > COLLAPSE_LINES;
}
