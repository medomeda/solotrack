/**
 * Canal d'arrivée (ADR 007, épic 2.5) : fonctions PURES, sans accès base ni variable d'environnement.
 * Une seule règle, partagée par la capture (canal figé du contact), les statistiques (tableau Attribution, quiz),
 * la reprise des contacts existants et l'affichage des anciennes Activités.
 *
 * Priorité (le premier qui s'applique gagne) :
 *  1. utm_source reconnu ; 2. utm_source inconnu : utm_medium reconnu, sinon « Autre » ; 3. sans source : utm_medium reconnu ;
 *  4. référent (hôte de la plateforme ignoré) reconnu, sinon « Site web » ; 5. « Comment nous avez-vous connu ? » reconnu
 *  (canal DÉCLARÉ) ; 6. « Lien direct ».
 */

import { ACQUISITION_CHANNELS, type AcquisitionChannel, TRAFFIC_FIELD_MAX_LENGTH } from "@/db/constants";

export type ChannelInput = {
  utmSource?: string | null;
  utmMedium?: string | null;
  /** Hôte seulement (déjà borné par la collecte). */
  referrerHost?: string | null;
  /** « Comment nous avez-vous connu ? » (texte du choix). */
  heardFrom?: string | null;
  /** Hôtes de la plateforme, ignorés comme référents (injectés : la fonction reste pure). */
  ownHosts?: readonly string[];
};

export type ChannelBasis =
  | "utm_source"
  | "utm_medium"
  | "unknown_source"
  | "referrer"
  | "unknown_referrer"
  | "heard_from"
  | "direct";

export type ChannelResolution = { channel: AcquisitionChannel; basis: ChannelBasis; isDeclared: boolean };

/** Garde-fou : une entrée plus longue est tronquée avant tout traitement (la collecte borne déjà à 100). */
const MAX_INPUT_LENGTH = 200;

/* -------------------------------------------------------------------------- */
/* Normalisation                                                              */
/* -------------------------------------------------------------------------- */

/** Minuscules, sans accents, `_` et `+` en espace, espaces repliés et rognés. `null`/`undefined` : chaîne vide. */
export function normalizeToken(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .slice(0, MAX_INPUT_LENGTH * 2)
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[_+]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_INPUT_LENGTH);
}

/**
 * Nom de campagne normalisé : minuscules, sans accents, tout séparateur (espace, `_`, `/`, `.`…) remplacé par `-`,
 * 100 caractères au plus ; vide -> null (la colonne `acquisition_campaign` exige 1 à 100 caractères).
 */
export function normalizeCampaign(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .slice(0, TRAFFIC_FIELD_MAX_LENGTH * 4)
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+/, "")
    .slice(0, TRAFFIC_FIELD_MAX_LENGTH)
    .replace(/-+$/, "");
  return cleaned === "" ? null : cleaned;
}

/* -------------------------------------------------------------------------- */
/* Table d'alias                                                              */
/* -------------------------------------------------------------------------- */

type AliasedChannel = Exclude<AcquisitionChannel, "website" | "other" | "direct">;

/** Jetons (source, medium, déclaration) comparés après `normalizeToken`, et hôtes de référent (égalité ou sous-domaine). */
export const CHANNEL_ALIASES: Record<AliasedChannel, { tokens: readonly string[]; hosts: readonly string[] }> = {
  facebook: {
    tokens: ["facebook", "fb", "face", "facebook.com", "fb.com"],
    hosts: ["facebook.com", "fb.com", "fb.me", "l.facebook.com", "lm.facebook.com", "m.facebook.com"],
  },
  instagram: {
    tokens: ["instagram", "ig", "insta", "instagram.com"],
    hosts: ["instagram.com", "l.instagram.com"],
  },
  whatsapp: {
    tokens: ["whatsapp", "wa", "whats app", "whatsapp.com"],
    hosts: ["whatsapp.com", "wa.me", "api.whatsapp.com"],
  },
  email: {
    tokens: ["email", "e-mail", "mail", "courriel", "newsletter", "emailing", "mailing"],
    hosts: ["mail.google.com", "outlook.live.com", "outlook.office.com", "mail.yahoo.com"],
  },
  linkedin: {
    tokens: ["linkedin", "lnkd.in", "linkedin.com"],
    hosts: ["linkedin.com", "lnkd.in"],
  },
  youtube: {
    tokens: ["youtube", "yt", "youtu.be", "youtube.com"],
    hosts: ["youtube.com", "youtu.be"],
  },
  tiktok: {
    tokens: ["tiktok", "tik tok", "tiktok.com"],
    hosts: ["tiktok.com", "vm.tiktok.com"],
  },
  search: {
    tokens: ["google", "bing", "duckduckgo", "qwant", "ecosia", "yahoo", "search", "seo", "organic", "recherche"],
    hosts: ["bing.com", "duckduckgo.com", "qwant.com", "ecosia.org", "search.yahoo.com"],
  },
  referral: {
    tokens: ["recommandation", "bouche a oreille", "parrainage", "referral", "ami", "amis", "collegue"],
    hosts: [],
  },
};

/** Motif des moteurs Google : `google.fr`, `www.google.com`, `google.co.uk`, `google.com.br` (pas `google.evil.com`). */
const GOOGLE_HOST = /^(?:[a-z0-9-]+\.)*google\.(?:com?\.)?[a-z]{2,3}$/;

/** Medium reconnu : seulement e-mail et recherche ; `social`, `cpc`, `video`… sont ambigus. */
const MEDIUM_ALIASES: Readonly<Record<string, AcquisitionChannel>> = {
  email: "email",
  "e-mail": "email",
  mail: "email",
  newsletter: "email",
  organic: "search",
  seo: "search",
  search: "search",
};

const ALIAS_ENTRIES = Object.entries(CHANNEL_ALIASES) as [
  AliasedChannel,
  { tokens: readonly string[]; hosts: readonly string[] },
][];

const TOKEN_TO_CHANNEL = new Map<string, AcquisitionChannel>(
  ALIAS_ENTRIES.flatMap(([channel, { tokens }]) =>
    tokens.map((token): [string, AcquisitionChannel] => [token, channel]),
  ),
);

const HOST_ENTRIES: readonly (readonly [string, AcquisitionChannel])[] = ALIAS_ENTRIES.flatMap(([channel, { hosts }]) =>
  hosts.map((host): readonly [string, AcquisitionChannel] => [host, channel]),
).sort((a, b) => b[0].length - a[0].length);

/** Hôte normalisé : minuscules, sans espace, sans `www.` ni point final. */
function normalizeHost(value: string | null | undefined): string {
  return (value ?? "")
    .slice(0, MAX_INPUT_LENGTH)
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
}

function isHostOrSubdomain(host: string, candidate: string): boolean {
  return host === candidate || host.endsWith(`.${candidate}`);
}

/** Canal d'un hôte de référent ; l'hôte le plus spécifique l'emporte (`mail.google.com` avant `google.*`). */
function channelOfHost(host: string): AcquisitionChannel | null {
  for (const [candidate, channel] of HOST_ENTRIES) {
    if (isHostOrSubdomain(host, candidate)) return channel;
  }
  return GOOGLE_HOST.test(host) ? "search" : null;
}

/** Mots de la déclaration, séparés par une seule espace, sans ponctuation de bord (`e-mail`, `lnkd.in` restent entiers). */
function wordsOf(text: string): string {
  return text
    .split(/[\s,;:!?()"'«»/\\|]+/u)
    .map((word) => word.replace(/^[.-]+|[.-]+$/g, ""))
    .filter(Boolean)
    .join(" ");
}

/**
 * « Comment nous avez-vous connu ? » : égalité de jeton, sinon mot (ou expression) entier. Plusieurs canaux
 * désignés, ou aucun : non reconnu.
 */
function channelOfHeardFrom(heardFrom: string | null | undefined): AcquisitionChannel | null {
  const token = normalizeToken(heardFrom);
  if (token === "") return null;
  const exact = TOKEN_TO_CHANNEL.get(token);
  if (exact) return exact;

  const padded = ` ${wordsOf(token)} `;
  const found = new Set<AcquisitionChannel>();
  for (const [alias, channel] of TOKEN_TO_CHANNEL) {
    if (padded.includes(` ${alias} `)) found.add(channel);
  }
  if (found.size !== 1) return null;
  return [...found][0] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Règle de décision                                                          */
/* -------------------------------------------------------------------------- */

function resolve(input: ChannelInput, includeHeardFrom: boolean): ChannelResolution {
  const source = normalizeToken(input.utmSource);
  const medium = normalizeToken(input.utmMedium);
  const mediumChannel = MEDIUM_ALIASES[medium] ?? null;

  // 1 à 3 : UTM
  if (source !== "") {
    const fromSource = TOKEN_TO_CHANNEL.get(source);
    if (fromSource) return { channel: fromSource, basis: "utm_source", isDeclared: false };
    if (mediumChannel) return { channel: mediumChannel, basis: "utm_medium", isDeclared: false };
    return { channel: "other", basis: "unknown_source", isDeclared: false };
  }
  if (mediumChannel) return { channel: mediumChannel, basis: "utm_medium", isDeclared: false };

  // 4 : référent (l'hôte de la plateforme elle-même est ignoré)
  const host = normalizeHost(input.referrerHost);
  const ownHosts = (input.ownHosts ?? []).map(normalizeHost).filter(Boolean);
  if (host !== "" && !ownHosts.some((own) => isHostOrSubdomain(host, own))) {
    const fromHost = channelOfHost(host);
    if (fromHost) return { channel: fromHost, basis: "referrer", isDeclared: false };
    return { channel: "website", basis: "unknown_referrer", isDeclared: false };
  }

  // 5 : déclaration
  if (includeHeardFrom) {
    const declared = channelOfHeardFrom(input.heardFrom);
    if (declared) return { channel: declared, basis: "heard_from", isDeclared: true };
  }

  // 6
  return { channel: "direct", basis: "direct", isDeclared: false };
}

/** Règle complète, « connu par » compris : canal figé du contact et fil d'activité. */
export function resolveChannel(input: ChannelInput): ChannelResolution {
  return resolve(input, true);
}

/** Canal observé (UTM, référent, lien direct), sans déclaration : colonnes « passage » des statistiques. */
export function resolveObservedChannel(input: Omit<ChannelInput, "heardFrom">): ChannelResolution {
  return resolve(input, false);
}

/* -------------------------------------------------------------------------- */
/* Lecture défensive                                                          */
/* -------------------------------------------------------------------------- */

export function isAcquisitionChannel(value: unknown): value is AcquisitionChannel {
  return typeof value === "string" && (ACQUISITION_CHANNELS as readonly string[]).includes(value);
}

/** Valeur stockée -> canal : NULL reste NULL (« Non attribué »), une valeur inconnue devient « Autre » (PRD §3.5). */
export function toAcquisitionChannel(value: string | null | undefined): AcquisitionChannel | null {
  if (value === null || value === undefined) return null;
  return isAcquisitionChannel(value) ? value : "other";
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export type ActivityChannel = { channel: AcquisitionChannel; isDeclared: boolean; campaign: string | null };

/**
 * Canal du passage porté par le `metadata` d'une Activité `quiz_completed` (ADR 007 §3). Une Activité écrite avant 2.5
 * n'a pas de `channel` : il est résolu ici depuis `utm`, `referrerHost` et `heardFrom`, sans jamais réécrire l'Activité.
 * Ne lève jamais d'exception ; `ownHosts` : voir `ChannelInput`.
 */
export function channelOfQuizActivity(metadata: unknown, ownHosts: readonly string[] = []): ActivityChannel {
  const meta = recordOf(metadata);
  const utm = recordOf(meta?.utm);
  const campaign = normalizeCampaign(stringOf(utm?.campaign));

  if (meta && isAcquisitionChannel(meta.channel)) {
    const storedCampaign = stringOf(meta.campaign);
    return {
      channel: meta.channel,
      isDeclared: meta.channelDeclared === true,
      campaign: storedCampaign ? normalizeCampaign(storedCampaign) : campaign,
    };
  }
  const resolution = resolveChannel({
    utmSource: stringOf(utm?.source),
    utmMedium: stringOf(utm?.medium),
    referrerHost: stringOf(meta?.referrerHost),
    heardFrom: stringOf(meta?.heardFrom),
    ownHosts,
  });
  return { channel: resolution.channel, isDeclared: resolution.isDeclared, campaign };
}
