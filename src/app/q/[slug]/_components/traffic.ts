/**
 * Origine du trafic de la page publique (PRD Phase 2 §2.4) : paramètres UTM de l'adresse et référent.
 * Fonctions pures ; les longueurs sont bornées comme côté serveur (100 par UTM, 500 pour le référent).
 */
import type { TrafficParams } from "./quiz-session";

const UTM_KEYS = [
  ["source", "utm_source"],
  ["medium", "utm_medium"],
  ["campaign", "utm_campaign"],
  ["term", "utm_term"],
  ["content", "utm_content"],
] as const;

const UTM_MAX_LENGTH = 100;
const REFERRER_MAX_LENGTH = 500;

/** UTM présents et non vides de la chaîne de requête (`?utm_source=…`), `undefined` s'il n'y en a aucun. */
export function readUtm(search: string): TrafficParams["utm"] {
  const params = new URLSearchParams(search);
  const utm: NonNullable<TrafficParams["utm"]> = {};
  for (const [key, param] of UTM_KEYS) {
    // Caractère nul retiré : le serveur refuserait toute la requête
    const value = params.get(param)?.replaceAll("\0", "").trim().slice(0, UTM_MAX_LENGTH);
    if (value) utm[key] = value;
  }
  return Object.keys(utm).length > 0 ? utm : undefined;
}

/**
 * Référent externe seulement : vide, invalide, non http(s) ou de la même origine que la page (rechargement,
 * navigation interne) donne `undefined`. Le serveur n'en conserve que l'hôte.
 */
export function readReferrer(referrer: string, ownOrigin: string): string | undefined {
  if (!referrer || referrer.length > REFERRER_MAX_LENGTH) return undefined;
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.origin === ownOrigin) return undefined;
    return referrer;
  } catch {
    return undefined;
  }
}

export function readTraffic(location: { search: string; origin: string }, referrer: string): TrafficParams {
  const traffic: TrafficParams = {};
  const utm = readUtm(location.search);
  if (utm) traffic.utm = utm;
  const external = readReferrer(referrer, location.origin);
  if (external) traffic.referrer = external;
  return traffic;
}
