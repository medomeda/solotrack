/**
 * Jeton de désinscription signé, sans état (ADR 008 §11) : `v1.<base64url(charge)>.<base64url(HMAC-SHA256)>`.
 * Charge = version (1 octet) + workspace + contact + message (16 octets chacun) ; message nul pour un test.
 * Clé `UNSUBSCRIBE_SECRET` (32 caractères au moins) : absente ou trop courte = erreur (fail secure).
 * Pas d'expiration (le lien d'un vieux message doit fonctionner) ; non réutilisable ailleurs : workspace et contact sont signés.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = 1;
const MAX_TOKEN_LENGTH = 200;

export type UnsubscribeTokenPayload = { workspaceId: string; contactId: string; messageId: string };

function secret(): Buffer {
  const value = process.env.UNSUBSCRIBE_SECRET;
  if (!value || value.length < 32) throw new Error("UNSUBSCRIBE_SECRET manquant ou trop court (32 caractères minimum)");
  return Buffer.from(value, "utf8");
}

const toBytes = (uuid: string) => Buffer.from(uuid.replace(/-/g, ""), "hex");
function fromBytes(bytes: Buffer): string {
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function sign(payload: Buffer): Buffer {
  return createHmac("sha256", secret()).update(payload).digest();
}

export function signUnsubscribeToken(payload: UnsubscribeTokenPayload): string {
  for (const id of [payload.workspaceId, payload.contactId, payload.messageId]) {
    if (!UUID_REGEX.test(id)) throw new Error("identifiant invalide pour le jeton");
  }
  const body = Buffer.concat([
    Buffer.from([VERSION]),
    toBytes(payload.workspaceId),
    toBytes(payload.contactId),
    toBytes(payload.messageId),
  ]);
  return `v1.${body.toString("base64url")}.${sign(body).toString("base64url")}`;
}

/** Charge d'un jeton authentique, `null` sinon (format, longueur, version, signature) : jamais d'exception ni de détail. */
export function verifyUnsubscribeToken(token: string): UnsubscribeTokenPayload | null {
  try {
    if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== "v1") return null;
    const body = Buffer.from(parts[1] as string, "base64url");
    const signature = Buffer.from(parts[2] as string, "base64url");
    if (body.length !== 49 || body[0] !== VERSION) return null;
    const expected = sign(body);
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
    return {
      workspaceId: fromBytes(body.subarray(1, 17)),
      contactId: fromBytes(body.subarray(17, 33)),
      messageId: fromBytes(body.subarray(33, 49)),
    };
  } catch {
    return null;
  }
}

export const isTestToken = (payload: UnsubscribeTokenPayload) => payload.contactId === NIL_UUID;
