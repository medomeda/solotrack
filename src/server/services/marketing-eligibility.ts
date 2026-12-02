/**
 * Règle d'éligibilité marketing en SQL (ADR 008 §3) : équivalent exact de `lib/marketing-eligibility.ts`
 * (test de parité). Une seule expression sert le filtre « Consentement », le panneau de la vue d'ensemble,
 * la résolution des destinataires au lancement et la relecture juste avant l'envoi.
 */
import { and, eq, type SQL, sql } from "drizzle-orm";

import type { MarketingState } from "@/db/constants";
import { contacts } from "@/db/schema";
import { db } from "@/lib/db";
import { SENDABLE_EMAIL_MAX_LENGTH, SENDABLE_EMAIL_PATTERN } from "@/lib/marketing-eligibility";

/** Adresse envoyable (forme minimale), expression booléenne sur `contacts.email`. */
export function sendableEmailSql(): SQL {
  return sql`(char_length(${contacts.email}) <= ${SENDABLE_EMAIL_MAX_LENGTH} and ${contacts.email} ~ ${SENDABLE_EMAIL_PATTERN})`;
}

/** État marketing calculé (`valid`, `unknown`, `unsubscribed`, `unreachable`) ; même priorité que la fonction pure. */
export function marketingStateSql(): SQL<MarketingState> {
  return sql<MarketingState>`(case
    when ${contacts.consentStatus} = 'withdrawn' then 'unsubscribed'
    when ${contacts.unreachableAt} is not null then 'unreachable'
    when ${contacts.consentStatus} = 'granted' then 'valid'
    else 'unknown' end)`;
}

/** Motif d'exclusion en SQL (`NULL` = destinataire) ; mêmes valeurs que `exclusionReason`. */
export function exclusionReasonSql(): SQL<string | null> {
  return sql<string | null>`(case
    when ${contacts.consentStatus} = 'withdrawn' then 'unsubscribed'
    when ${contacts.unreachableAt} is not null then 'unreachable'
    when ${contacts.consentStatus} <> 'granted' then 'unknown_consent'
    when not ${sendableEmailSql()} then 'invalid_email'
    else null end)`;
}

/** Contacts éligibles du workspace : condition à combiner avec les autres filtres. */
export function eligibleCondition(workspaceId: string): SQL {
  return and(
    eq(contacts.workspaceId, workspaceId),
    eq(contacts.consentStatus, "granted"),
    sql`${contacts.unreachableAt} is null`,
    sendableEmailSql(),
  ) as SQL;
}

export type MarketingOverview = Record<MarketingState, number> & { total: number };

/** Répartition réelle des contacts d'un workspace par état (panneau « Consentement et désinscription »). */
export async function countByMarketingState(workspaceId: string): Promise<MarketingOverview> {
  const state = marketingStateSql();
  const rows = await db
    .select({ state, total: sql<number>`count(*)::int` })
    .from(contacts)
    .where(eq(contacts.workspaceId, workspaceId))
    .groupBy(state);
  const overview: MarketingOverview = { valid: 0, unknown: 0, unsubscribed: 0, unreachable: 0, total: 0 };
  for (const row of rows) {
    overview[row.state] = row.total;
    overview.total += row.total;
  }
  return overview;
}
