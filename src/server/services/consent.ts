/**
 * Consentement marketing (ADR 008 §3) : SEUL module qui écrit les colonnes `contacts.consent_*`.
 * Transitions : unknown -> granted (consentement explicite, attestation) ; withdrawn -> granted (nouveau consentement
 * explicite POSTÉRIEUR au retrait, ou « Se réabonner » par le contact, jamais après une plainte) ; granted | unknown ->
 * withdrawn (désinscription, plainte). Jamais de `granted` par import, saisie manuelle, case décochée ou action de l'admin
 * sur un Désinscrit. Les fonctions `*InTx` s'exécutent dans la transaction de l'appelant.
 */
import { and, eq, ne, sql } from "drizzle-orm";

import type { ConsentWithdrawnReason } from "@/db/constants";
import { consentAttestations, contacts, emailMessages, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import {
  type AttestConsentData,
  CONSENT_ATTESTATION_SOURCE,
  CONSENT_ATTESTATION_TEXT,
  CONSENT_ATTESTATION_VERSION,
  CONSENT_RESUBSCRIBE_SOURCE,
  type PreviewAttestationData,
} from "@/server/schemas/consent";
import type { BulkScope } from "@/server/schemas/contact-bulk";
import { resolveScope } from "@/server/services/contact-bulk";
import type { ContactWriteContext, DbTransaction } from "@/server/services/contacts";
import { exitActiveEnrollmentsInTx } from "@/server/services/sequence-enrollment";
import type { WorkspaceContext } from "@/server/services/workspace-context";

export type ConsentMethod = "quiz" | "api" | "attested";

export type RecordConsentInput = {
  method: ConsentMethod;
  /** Date du consentement (non future, tolérance d'horloge de 2 minutes). */
  at: Date;
  /** Source lisible (« Quiz : Talent », « Formulaire du site »…) : preuve écrite sur le contact. */
  source: string;
  /** Version du texte accepté (quiz), le cas échéant. */
  textVersion?: number | null;
  attestationId?: string | null;
  /**
   * Porte du texte (quiz sous l'ancien texte, ADR 008 §3) : la preuve est écrite (si le contact n'en a pas) et tracée,
   * mais le statut reste `unknown`.
   */
  gated?: boolean;
};

export type RecordConsentOutcome =
  /** Statut passé à `granted`. */
  | "granted"
  /** Porte fermée : preuve écrite, statut inchangé. */
  | "proof_only"
  /** Rien à faire (déjà valide, ou porte fermée sans preuve à écrire). */
  | "unchanged"
  /** Désinscrit : la date du consentement n'est pas strictement postérieure au retrait. */
  | "refused_before_withdrawal"
  /** Désinscrit : une attestation ne remet jamais un Désinscrit à valide. */
  | "refused_withdrawn"
  | "refused_future"
  | "not_found";

const FUTURE_TOLERANCE_MS = 2 * 60 * 1000;

/**
 * Enregistre un consentement EXPLICITE (table des transitions de l'ADR 008 §3). Verrouille la ligne du contact.
 * `consent_recorded` n'est écrite qu'aux transitions de statut (et pour la preuve d'une porte fermée), jamais pour un
 * contact déjà valide.
 */
export async function recordConsentInTx(
  tx: DbTransaction,
  ctx: ContactWriteContext,
  contactId: string,
  input: RecordConsentInput,
): Promise<RecordConsentOutcome> {
  const [current] = await tx
    .select({
      status: contacts.consentStatus,
      consentAt: contacts.consentAt,
      withdrawnAt: contacts.consentWithdrawnAt,
    })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)))
    .limit(1)
    .for("update");
  if (!current) return "not_found";
  if (input.at.getTime() > Date.now() + FUTURE_TOLERANCE_MS) return "refused_future";

  const textVersion = input.textVersion ?? null;
  const metadata = {
    method: input.method,
    source: input.source,
    ...(textVersion !== null ? { textVersion } : {}),
    ...(input.attestationId ? { attestationId: input.attestationId } : {}),
  };

  if (input.gated) {
    // Statut inchangé ; la preuve n'est posée que si le contact n'en a aucune (jamais d'écrasement)
    if (current.status !== "unknown" || current.consentAt !== null) return "unchanged";
    await tx
      .update(contacts)
      .set({ consentAt: input.at, consentSource: input.source, consentTextVersion: textVersion })
      .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)));
    await tx.insert(interactions).values({
      workspaceId: ctx.workspaceId,
      contactId,
      type: "consent_recorded",
      metadata: { ...metadata, gated: true },
      createdBy: ctx.userId,
    });
    return "proof_only";
  }

  if (current.status === "granted") return "unchanged";
  if (current.status === "withdrawn") {
    // PRD §4.5 : un Désinscrit ne redevient valide que par un nouveau consentement explicite du contact (case cochée du quiz)
    // ou par « Se réabonner » : ni l'attestation de l'admin, ni l'API (POST /api/contacts, éditeur) ne le peuvent
    if (input.method !== "quiz") return "refused_withdrawn";
    if (!current.withdrawnAt || input.at.getTime() <= current.withdrawnAt.getTime()) {
      return "refused_before_withdrawal";
    }
  }

  await tx
    .update(contacts)
    .set({
      consentStatus: "granted",
      consentAt: input.at,
      consentSource: input.source,
      consentTextVersion: textVersion,
      consentAttestationId: input.attestationId ?? null,
      consentWithdrawnAt: null,
      consentWithdrawnReason: null,
    })
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)));
  await tx.insert(interactions).values({
    workspaceId: ctx.workspaceId,
    contactId,
    type: "consent_recorded",
    metadata,
    createdBy: ctx.userId,
  });
  return "granted";
}

/** Origine du retrait ; `sequenceId` / `stepId` : message d'une Séquence (relus sur le message s'ils ne sont pas fournis). */
export type WithdrawOrigin = {
  messageId?: string | null;
  campaignId?: string | null;
  sequenceId?: string | null;
  stepId?: string | null;
};

/**
 * Désinscription (lien, un clic de la messagerie, plainte). Idempotente : un contact déjà désinscrit ne change pas
 * et n'écrit rien (sauf une plainte, qui durcit le motif : « Se réabonner » devient impossible). Quand le statut change :
 * Activité `email_unsubscribed`, `unsubscribed_at` du message d'origine, envois en attente (`queued`) du contact annulés.
 * `userId` de l'Activité : nul (acteur système ou contact lui-même).
 */
export async function withdrawConsentInTx(
  tx: DbTransaction,
  workspaceId: string,
  contactId: string,
  reason: ConsentWithdrawnReason,
  origin: WithdrawOrigin = {},
): Promise<{ changed: boolean }> {
  const withdrawn = await tx
    .update(contacts)
    .set({ consentStatus: "withdrawn", consentWithdrawnAt: sql`now()`, consentWithdrawnReason: reason })
    .where(
      and(eq(contacts.workspaceId, workspaceId), eq(contacts.id, contactId), ne(contacts.consentStatus, "withdrawn")),
    )
    .returning({ id: contacts.id });

  let isChange = withdrawn.length > 0;
  if (!isChange && reason === "complaint") {
    // Déjà désinscrit par le lien : la plainte rend le retrait définitif côté contact (pas de « Se réabonner »)
    const upgraded = await tx
      .update(contacts)
      .set({ consentWithdrawnReason: "complaint" })
      .where(
        and(
          eq(contacts.workspaceId, workspaceId),
          eq(contacts.id, contactId),
          eq(contacts.consentStatus, "withdrawn"),
          ne(contacts.consentWithdrawnReason, "complaint"),
        ),
      )
      .returning({ id: contacts.id });
    isChange = upgraded.length > 0;
  }
  if (!isChange) return { changed: false };

  // Message d'une Séquence : l'Activité porte la Séquence et l'e-mail (ADR 009 §10)
  let sequence = { sequenceId: origin.sequenceId ?? null, stepId: origin.stepId ?? null };
  if (origin.messageId && !sequence.sequenceId) {
    const [message] = await tx
      .select({ sequenceId: emailMessages.sequenceId, stepId: emailMessages.sequenceStepId })
      .from(emailMessages)
      .where(and(eq(emailMessages.workspaceId, workspaceId), eq(emailMessages.id, origin.messageId)))
      .limit(1);
    if (message?.sequenceId) sequence = { sequenceId: message.sequenceId, stepId: message.stepId };
  }
  await tx.insert(interactions).values({
    workspaceId,
    contactId,
    type: "email_unsubscribed",
    metadata: {
      reason,
      campaignId: origin.campaignId ?? null,
      messageId: origin.messageId ?? null,
      ...(sequence.sequenceId ? sequence : {}),
    },
    createdBy: null,
  });
  if (origin.messageId) {
    await tx
      .update(emailMessages)
      .set({ unsubscribedAt: sql`now()` })
      .where(
        and(
          eq(emailMessages.workspaceId, workspaceId),
          eq(emailMessages.id, origin.messageId),
          eq(emailMessages.contactId, contactId),
          sql`${emailMessages.unsubscribedAt} is null`,
        ),
      );
  }
  await tx
    .update(emailMessages)
    .set({ status: "cancelled", skipReason: "unsubscribed", lockedAt: null })
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        eq(emailMessages.contactId, contactId),
        eq(emailMessages.status, "queued"),
      ),
    );
  // Toutes ses inscriptions actives sortent (ADR 009 §6), une Activité `sequence_exited` chacune
  await exitActiveEnrollmentsInTx(tx, workspaceId, { contactId }, "unsubscribed");
  return { changed: true };
}

export type ResubscribeOutcome = "resubscribed" | "unchanged" | "refused_complaint" | "not_found";

/**
 * « Se réabonner » par le contact lui-même. Refusé après une plainte (nouveau consentement explicite seulement) ;
 * sans effet si le contact n'est pas désinscrit. Ne rend pas la joignabilité (`unreachable_at` intact).
 */
export async function resubscribeInTx(
  tx: DbTransaction,
  workspaceId: string,
  contactId: string,
): Promise<ResubscribeOutcome> {
  const [current] = await tx
    .select({ status: contacts.consentStatus, reason: contacts.consentWithdrawnReason })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.id, contactId)))
    .limit(1)
    .for("update");
  if (!current) return "not_found";
  if (current.status !== "withdrawn") return "unchanged";
  if (current.reason === "complaint") return "refused_complaint";

  await tx
    .update(contacts)
    .set({
      consentStatus: "granted",
      consentAt: new Date(),
      consentSource: CONSENT_RESUBSCRIBE_SOURCE,
      consentTextVersion: null,
      consentAttestationId: null,
      consentWithdrawnAt: null,
      consentWithdrawnReason: null,
    })
    .where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.id, contactId)));
  await tx.insert(interactions).values({
    workspaceId,
    contactId,
    type: "email_resubscribed",
    metadata: { method: "link" },
    createdBy: null,
  });
  return "resubscribed";
}

/* -------------------------------------------------------------------------- */
/* Attestation en masse (admin)                                               */
/* -------------------------------------------------------------------------- */

export type AttestationPreview = {
  /** Contacts dans la portée. */
  matched: number;
  /** Passeront à « consentement valide » (consentement inconnu). */
  willBecomeValid: number;
  /** Déjà valides : inchangés. */
  alreadyValid: number;
  /** Désinscrits : jamais touchés. */
  withdrawn: number;
  /** Texte exact que l'admin atteste (constante serveur) et sa version. */
  statementText: string;
  statementVersion: number;
};

class AttestationConflict extends Error {}

async function countScope(tx: DbTransaction, where: ReturnType<typeof sql>) {
  const [row] = await tx
    .select({
      matched: sql<number>`count(*)::int`,
      willBecomeValid: sql<number>`(count(*) filter (where ${contacts.consentStatus} = 'unknown'))::int`,
      alreadyValid: sql<number>`(count(*) filter (where ${contacts.consentStatus} = 'granted'))::int`,
      withdrawn: sql<number>`(count(*) filter (where ${contacts.consentStatus} = 'withdrawn'))::int`,
    })
    .from(contacts)
    .where(where);
  return row ?? { matched: 0, willBecomeValid: 0, alreadyValid: 0, withdrawn: 0 };
}

/** Décompte affiché à l'admin avant de confirmer (droit `configure`, vérifié par l'action). */
export async function previewAttestation(
  ctx: WorkspaceContext,
  data: PreviewAttestationData,
): Promise<Result<AttestationPreview>> {
  try {
    return await db.transaction(async (tx) => {
      const scope = await resolveScope(tx, ctx, data.scope);
      if (!scope.success) return scope;
      const counts = await countScope(tx, scope.data.where);
      return ok({
        ...counts,
        statementText: CONSENT_ATTESTATION_TEXT,
        statementVersion: CONSENT_ATTESTATION_VERSION,
      });
    });
  } catch (e) {
    log("error", "consent.preview_failed", { workspaceId: ctx.workspaceId, errorName: errorName(e) });
    return fail("INTERNAL");
  }
}

function errorName(e: unknown): string {
  return e instanceof Error ? e.name : "unknown";
}

function describeScope(scope: BulkScope, matched: number): string {
  return scope.kind === "ids"
    ? `Sélection de ${matched} contact${matched > 1 ? "s" : ""}`
    : `Résultats d'un filtre (${matched} contact${matched > 1 ? "s" : ""})`;
}

/**
 * Attestation de consentement en masse (droit `configure`, vérifié par l'action) : une pièce `consent_attestations`
 * (texte exact, version, preuve, périmètre), les contacts « inconnus » du périmètre passent à valide (Désinscrits jamais
 * touchés, déjà valides inchangés, preuve existante conservée), une Activité `consent_recorded` par contact modifié.
 * UNE transaction ; refus si le décompte réel diffère de celui que l'admin a confirmé.
 */
export async function attestConsent(
  ctx: WorkspaceContext,
  data: AttestConsentData,
): Promise<Result<{ attestationId: string; contactCount: number; skippedValid: number; skippedWithdrawn: number }>> {
  try {
    return await db.transaction(async (tx) => {
      const scope = await resolveScope(tx, ctx, data.scope);
      if (!scope.success) return scope;
      const counts = await countScope(tx, scope.data.where);
      if (counts.willBecomeValid !== data.expectedCount) {
        return fail(
          "VALIDATION",
          { currentCount: counts.willBecomeValid },
          "Le nombre de contacts concernés a changé : relisez le récapitulatif puis recommencez.",
        );
      }
      if (counts.willBecomeValid === 0) {
        return fail("VALIDATION", undefined, "Aucun contact à attester dans cette sélection.");
      }

      const [attestation] = await tx
        .insert(consentAttestations)
        .values({
          workspaceId: ctx.workspaceId,
          createdBy: ctx.userId,
          statementText: CONSENT_ATTESTATION_TEXT,
          statementVersion: CONSENT_ATTESTATION_VERSION,
          proofReference: data.proofReference,
          scopeLabel: data.scopeLabel ?? describeScope(data.scope, counts.matched),
          contactCount: counts.willBecomeValid,
        })
        .returning({ id: consentAttestations.id });
      if (!attestation) throw new Error("attestation_insert_empty");

      const now = new Date();
      const metadata = { method: "attested", source: CONSENT_ATTESTATION_SOURCE, attestationId: attestation.id };
      const written = await tx.execute(sql`
        with updated as (
          update ${contacts}
          set consent_status = 'granted',
              consent_at = coalesce(consent_at, ${now}::timestamptz),
              consent_source = coalesce(consent_source, ${CONSENT_ATTESTATION_SOURCE}::text),
              consent_attestation_id = ${attestation.id}::uuid,
              updated_at = now()
          where ${scope.data.where} and ${contacts.consentStatus} = 'unknown'
          returning ${contacts.id} as id
        )
        insert into interactions (workspace_id, contact_id, type, metadata, created_by)
        select ${ctx.workspaceId}::uuid, id, 'consent_recorded', ${JSON.stringify(metadata)}::jsonb, ${ctx.userId}::uuid
        from updated
        returning id
      `);
      if (written.rows.length !== counts.willBecomeValid) throw new AttestationConflict();

      log("info", "consent.attested", {
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        attestationId: attestation.id,
        contactCount: counts.willBecomeValid,
      });
      return ok({
        attestationId: attestation.id,
        contactCount: counts.willBecomeValid,
        skippedValid: counts.alreadyValid,
        skippedWithdrawn: counts.withdrawn,
      });
    });
  } catch (e) {
    if (e instanceof AttestationConflict) {
      return fail("VALIDATION", undefined, "Le nombre de contacts concernés a changé : relisez puis recommencez.");
    }
    log("error", "consent.attest_failed", { workspaceId: ctx.workspaceId, errorName: errorName(e) });
    return fail("INTERNAL");
  }
}
