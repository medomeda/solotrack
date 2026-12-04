import { type ActivityChannel, channelOfQuizActivity } from "@/lib/channel";
import { EMAIL_ACTIVITY_LABELS, ENROLLMENT_EXIT_REASON_LABELS } from "@/lib/email-labels";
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
  /** Liaison entre deux valeurs : « → » pour une transition, « — profil » pour un quiz. */
  separator: string;
  /** Détail dépliable d'un quiz complété (réponses, « connu par », UTM) ; null pour les autres types. */
  quiz: QuizActivityDetails | null;
  /** Page liée (Séquence d'une entrée, d'une sortie ou d'un e-mail envoyé), `null` sinon. */
  href: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lien vers la Séquence de l'Activité (identifiant relu défensivement dans la metadata). */
function sequenceHref(metadata: ContactActivity["metadata"]): string | null {
  const id = readString(metadata, "sequenceId");
  return id && UUID_PATTERN.test(id) ? `/emails/sequences/${id}` : null;
}

/** Contenu dépliable d'une Activité `quiz_completed`, lu défensivement dans sa metadata. */
export type QuizActivityDetails = {
  answers: { question: string; answer: string }[];
  heardFrom: string | null;
  /** Paramètres UTM présents, avec leur libellé français, dans l'ordre source, support, campagne, terme, contenu. */
  utm: { label: string; value: string }[];
  referrerHost: string | null;
  /** `null` si la metadata ne dit rien du consentement. */
  hasConsent: boolean | null;
  /** Points par profil (ADR 005), dans l'ordre écrit par le serveur ; vide pour une Activité antérieure. */
  profileScores: { profileName: string; points: number }[];
  /** Score global (mode « par plage de score », ADR 006) ; `null` en mode profils et pour une Activité antérieure. */
  score: { total: number; max: number } | null;
  /** Champs complémentaires renseignés : libellé et valeur tels qu'affichés à la répondante. */
  extraFields: { label: string; value: string }[];
  /** Moment de la capture, en français (« Avant le résultat »…) ; `null` si inconnu (Activité antérieure). */
  captureMoment: string | null;
  /** Canal de ce passage (ADR 007) ; relu pour une Activité antérieure à l'attribution. Un référent de l'application elle-même y compte comme « Site web ». */
  channel: ActivityChannel;
};

const CAPTURE_MOMENTS: Record<string, string> = {
  before_result: "Avant le résultat",
  after_result_required: "Après le résultat (formulaire obligatoire)",
  after_result_optional: "Après le résultat (formulaire facultatif)",
};

const MINUTE_MS = 60_000;

/** Délai entre le résultat et la capture, en français (« 3 min plus tard ») ; `null` si l'une des dates manque ou est incohérente. */
export function formatCaptureDelay(completedAt: string | null, capturedAt: string | null): string | null {
  if (!completedAt || !capturedAt) return null;
  const delay = Date.parse(capturedAt) - Date.parse(completedAt);
  if (!Number.isFinite(delay) || delay < 0) return null;
  if (delay < MINUTE_MS) return "moins d'une minute plus tard";
  const minutes = Math.floor(delay / MINUTE_MS);
  if (minutes < 60) return `${minutes} min plus tard`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h${minutes % 60 > 0 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""} plus tard`;
}

/** Moment de la capture affiché : mode, puis délai quand la capture a suivi le résultat. */
function captureMomentOf(metadata: NonNullable<ContactActivity["metadata"]>): string | null {
  const mode = nonEmpty(metadata.captureMode);
  const label = mode ? (CAPTURE_MOMENTS[mode] ?? null) : null;
  if (!label) return null;
  if (mode === "before_result") return label;
  const delay = formatCaptureDelay(nonEmpty(metadata.completedAt), nonEmpty(metadata.capturedAt));
  return delay ? `${label}, ${delay}` : label;
}

function readString(metadata: ContactActivity["metadata"], key: string): string | null {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

const ORIGIN_LABELS: Record<string, string> = {
  manual: "Saisie manuelle",
  api: "Via l'API",
  import: "Via un import",
  quiz: "Quiz",
};

const UTM_LABELS = [
  ["source", "Source"],
  ["medium", "Support"],
  ["campaign", "Campagne"],
  ["term", "Terme"],
  ["content", "Contenu"],
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** Détail d'un quiz complété : tout champ absent ou mal formé est ignoré, jamais d'erreur. */
export function readQuizDetails(metadata: ContactActivity["metadata"]): QuizActivityDetails | null {
  if (!metadata) return null;
  const answers = Array.isArray(metadata.answers)
    ? metadata.answers.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        const question = nonEmpty(entry.question);
        const answer = nonEmpty(entry.answer);
        return question && answer ? [{ question, answer }] : [];
      })
    : [];
  const rawUtm = isRecord(metadata.utm) ? metadata.utm : null;
  const utm = rawUtm
    ? UTM_LABELS.flatMap(([key, label]) => {
        const value = nonEmpty(rawUtm[key]);
        return value ? [{ label, value }] : [];
      })
    : [];
  const consent =
    isRecord(metadata.consent) && typeof metadata.consent.given === "boolean" ? metadata.consent.given : null;
  const profileScores = Array.isArray(metadata.profileScores)
    ? metadata.profileScores.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        const profileName = nonEmpty(entry.profileName);
        const points = entry.points;
        return profileName && typeof points === "number" && Number.isFinite(points) ? [{ profileName, points }] : [];
      })
    : [];
  // Sans `scoringMode` (Activité antérieure à l'ADR 006), lecture = mode profils : pas de score
  const score =
    metadata.scoringMode === "ranges" &&
    typeof metadata.totalScore === "number" &&
    Number.isFinite(metadata.totalScore) &&
    typeof metadata.maxScore === "number" &&
    Number.isFinite(metadata.maxScore)
      ? { total: metadata.totalScore, max: metadata.maxScore }
      : null;
  const extraFields = Array.isArray(metadata.extraFields)
    ? metadata.extraFields.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        const label = nonEmpty(entry.label);
        const value = nonEmpty(entry.value);
        return label && value ? [{ label, value }] : [];
      })
    : [];
  const details: QuizActivityDetails = {
    answers,
    heardFrom: nonEmpty(metadata.heardFrom),
    utm,
    referrerHost: nonEmpty(metadata.referrerHost),
    hasConsent: consent,
    profileScores,
    score,
    extraFields,
    captureMoment: captureMomentOf(metadata),
    channel: channelOfQuizActivity(metadata),
  };
  const isEmpty =
    answers.length === 0 &&
    !details.heardFrom &&
    utm.length === 0 &&
    !details.referrerHost &&
    consent === null &&
    profileScores.length === 0 &&
    score === null &&
    extraFields.length === 0 &&
    details.captureMoment === null;
  return isEmpty ? null : details;
}

export function describeActivity(activity: ContactActivity): ActivityView {
  const base: ActivityView = {
    family: "unknown",
    label: "Activité",
    prefix: "Activité",
    values: [],
    detail: null,
    body: null,
    separator: " → ",
    quiz: null,
    href: null,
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
      // Objet : `metadata.subject` (écrit depuis le lot 3), sinon `content` (où l'exécuteur l'a toujours écrit :
      // couvre les Activités déjà en base)
      return {
        ...base,
        family: "email",
        label: "E-mail envoyé",
        prefix: "E-mail envoyé",
        detail: readString(metadata, "subject") ?? (activity.content?.trim() || null),
        href: sequenceHref(metadata),
      };
    case "sequence_entered":
    case "sequence_exited": {
      const isEntered = activity.type === "sequence_entered";
      const prefix = isEntered ? "Entrée dans la Séquence" : "Sortie de la Séquence";
      // Nom de la Séquence au moment de l'événement (`content`) ; motif de sortie en précision
      const name = activity.content?.trim() || null;
      const reason = readString(metadata, "reason");
      const reasonLabel = reason
        ? (ENROLLMENT_EXIT_REASON_LABELS[reason as keyof typeof ENROLLMENT_EXIT_REASON_LABELS] ?? null)
        : null;
      const detail = isEntered ? null : reasonLabel;
      const href = sequenceHref(metadata);
      if (!name) return { ...base, family: "email", label: prefix, prefix, detail, href };
      return { ...base, family: "email", label: `${prefix} ${name}`, prefix, values: [name], detail, href };
    }
    case "email_clicked":
    case "email_bounced":
    case "email_unsubscribed":
    case "email_resubscribed":
    case "consent_recorded": {
      const label = EMAIL_ACTIVITY_LABELS[activity.type] ?? "E-mail";
      return { ...base, family: "email", label, prefix: label, detail: readString(metadata, "subject") };
    }
    case "appointment_booked":
      return { ...base, family: "appointment", label: "Rendez-vous pris", prefix: "Rendez-vous pris" };
    case "purchase":
      return { ...base, family: "purchase", label: "Achat", prefix: "Achat" };
    case "quiz_completed": {
      const quizTitle = readString(metadata, "quizTitle");
      const profileName = readString(metadata, "profileName");
      const quiz = readQuizDetails(metadata);
      if (!quizTitle) {
        const label = profileName ? `Quiz complété — profil ${profileName}` : "Quiz complété";
        return { ...base, family: "quiz", label, prefix: label, quiz };
      }
      const values = profileName ? [quizTitle, profileName] : [quizTitle];
      return {
        ...base,
        family: "quiz",
        label: `Quiz complété : ${values.join(" — profil ")}`,
        prefix: "Quiz complété :",
        values,
        separator: " — profil ",
        quiz,
      };
    }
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
