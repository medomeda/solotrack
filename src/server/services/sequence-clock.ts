/**
 * Horloge des Séquences (ADR 009 §3) : UNE expression SQL calcule l'échéance d'un e-mail de Séquence.
 * - délai 0 : échéance = point de départ (« immédiatement ») ;
 * - sinon : jour de Paris du point de départ + N jours, à l'heure d'envoi (heure de Paris).
 * L'heure d'envoi est bornée à 6 h-21 h : jamais dans le trou ni le doublon du changement d'heure (2 h-3 h), donc sans
 * ambiguïté. Aucun jumeau TypeScript : l'interface affiche `next_due_at` lu en base.
 */
import { type SQL, sql } from "drizzle-orm";

import { EMAIL_SEQUENCE_MAX_LATENESS_DAYS } from "@/db/constants";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Au-delà de ce retard, l'e-mail n'est pas envoyé (`too_late`) et le suivant est re-cadencé depuis maintenant. */
export const SEQUENCE_MAX_LATENESS_MS = EMAIL_SEQUENCE_MAX_LATENESS_DAYS * DAY_MS;

/**
 * Échéance en SQL. `anchor` : `timestamptz` ; `delayDays` : entier (0 à 365) ; `sendHour` : entier (6 à 21).
 * Les trois arguments sont des fragments SQL (colonnes ou paramètres typés, ex. `${date}::timestamptz`).
 */
export function dueAtSql(anchor: SQL, delayDays: SQL, sendHour: SQL): SQL<Date> {
  return sql<Date>`(case when (${delayDays})::int = 0 then (${anchor})::timestamptz
    else (((((${anchor})::timestamptz at time zone 'Europe/Paris')::date + (${delayDays})::int)
      + make_time((${sendHour})::int, 0, 0)) at time zone 'Europe/Paris') end)`;
}
