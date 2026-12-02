"use server";

import { z } from "zod";

import { ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { attestConsentSchema, previewAttestationSchema } from "@/server/schemas/consent";
import { type AttestationPreview, attestConsent, previewAttestation } from "@/server/services/consent";
import { countByMarketingState, type MarketingOverview } from "@/server/services/marketing-eligibility";

/** Entrée : aucune. Tous les rôles. Sortie : `{ valid, unknown, unsubscribed, unreachable, total }` (panneau de la vue d'ensemble). */
export async function getConsentOverviewAction(input?: unknown): Promise<Result<MarketingOverview>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await countByMarketingState(ctx.workspaceId)));
}

/**
 * Entrée : `{ scope }` (même portée que les actions groupées : `{ kind: "ids", ids }` ou `{ kind: "filter", query, expectedCount }`).
 * Rôle : admin. Sortie : décompte (passeront à valide, déjà valides, désinscrits exclus) et texte exact d'attestation.
 */
export async function previewAttestationAction(input: unknown): Promise<Result<AttestationPreview>> {
  return runAction(input, previewAttestationSchema, "configure", (ctx, data) => previewAttestation(ctx, data));
}

/**
 * Entrée : `{ scope, proofReference (1-500, obligatoire), scopeLabel?, acknowledged: true, expectedCount }`. Rôle : admin
 * (éditeur et lecture seule : `FORBIDDEN`). Le texte d'attestation est une constante serveur.
 */
export async function attestConsentAction(
  input: unknown,
): Promise<Result<{ attestationId: string; contactCount: number; skippedValid: number; skippedWithdrawn: number }>> {
  return runAction(input, attestConsentSchema, "configure", (ctx, data) => attestConsent(ctx, data), [
    "/contacts",
    "/emails",
  ]);
}
