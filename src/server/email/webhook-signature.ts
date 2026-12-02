/**
 * Signature des webhooks Resend (format Svix), vérifiée À LA MAIN avec `node:crypto` (ADR 008 §8) : pas de dépendance.
 * Signé : `"<svix-id>.<svix-timestamp>.<corps brut>"` en HMAC-SHA256, clé = base64 du secret sans le préfixe `whsec_`.
 * L'en-tête `svix-signature` porte une ou plusieurs signatures `v1,<base64>` séparées par des espaces (rotation du secret).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

function secretKey(secret: string): Buffer {
  return Buffer.from(secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret, "base64");
}

export function computeSvixSignature(secret: string, id: string, timestamp: string, body: string): string {
  return createHmac("sha256", secretKey(secret)).update(`${id}.${timestamp}.${body}`).digest("base64");
}

/** Vrai seulement si l'horodatage est dans ±5 minutes ET qu'au moins une signature `v1` correspond (temps constant). */
export function verifySvixSignature(args: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signatureHeader: string | null;
  body: string;
  nowMs?: number;
}): boolean {
  const { secret, id, timestamp, signatureHeader, body } = args;
  if (!secret || !id || !timestamp || !signatureHeader) return false;
  if (!/^\d{1,12}$/.test(timestamp)) return false;
  const nowSeconds = Math.floor((args.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) return false;

  const expected = Buffer.from(computeSvixSignature(secret, id, timestamp, body), "base64");
  let isValid = false;
  for (const candidate of signatureHeader.split(" ")) {
    const [version, value] = candidate.split(",");
    if (version !== "v1" || !value) continue;
    const given = Buffer.from(value, "base64");
    // Pas de sortie anticipée : toutes les signatures sont comparées
    if (given.length === expected.length && timingSafeEqual(given, expected)) isValid = true;
  }
  return isValid;
}
