/**
 * Transport d'e-mails (ADR 008 §9) : interface et choix du mode. Trois modes (`EMAIL_TRANSPORT`) :
 * `simulated` (défaut : AUCUN appel réseau, le message rendu est conservé en base), `allowlist` (réel limité, hors production :
 * seules les adresses autorisées reçoivent un vrai e-mail, les autres sont simulées), `resend` (réel).
 * Les tests injectent un faux transport ; le client Resend n'est jamais construit en mode simulé.
 */
import type { EmailTransportKind } from "@/db/constants";
import { log } from "@/lib/logger";
import { type EmailEnv, readEmailEnv } from "@/server/email/config";
import { AllowlistTransport } from "@/server/email/transport-allowlist";
import { ResendTransport } from "@/server/email/transport-resend";
import { SimulatedTransport } from "@/server/email/transport-simulated";
import type { EmailTransport } from "@/server/email/transport-types";

export type { EmailTransport, OutgoingEmail, SendOptions, SendOutcome } from "@/server/email/transport-types";

export type EmailTransportInfo = {
  requestedMode: EmailEnv["requestedMode"];
  effectiveMode: EmailEnv["effectiveMode"];
  /** Vrai si aucun e-mail réel ne part (mode simulé, ou repli par absence de clé) : bandeau de l'interface. */
  isSimulated: boolean;
  isFallbackToSimulated: boolean;
};

export function getEmailTransportInfo(env: NodeJS.ProcessEnv = process.env): EmailTransportInfo {
  const resolved = readEmailEnv(env);
  return {
    requestedMode: resolved.requestedMode,
    effectiveMode: resolved.effectiveMode,
    isSimulated: resolved.effectiveMode === "simulated",
    isFallbackToSimulated: resolved.isFallbackToSimulated,
  };
}

/**
 * Transport du mode courant. `allowlist` est REFUSÉ en production (erreur, pas de repli : un mode de recette ne doit pas
 * tourner en production). Une demande de mode réel sans clé ou sans adresse d'envoi : repli simulé avec avertissement.
 */
export function getEmailTransport(env: NodeJS.ProcessEnv = process.env): EmailTransport {
  const resolved = readEmailEnv(env);
  if (resolved.requestedMode === "allowlist" && env.NODE_ENV === "production") {
    throw new Error("EMAIL_TRANSPORT=allowlist est interdit en production");
  }
  if (resolved.isFallbackToSimulated) {
    log("warn", "email.transport.fallback_simulated", { requestedMode: resolved.requestedMode });
  }
  if (resolved.effectiveMode === "simulated" || !resolved.apiKey) return new SimulatedTransport();
  const real = new ResendTransport(resolved.apiKey);
  if (resolved.effectiveMode === "resend") return real;
  return new AllowlistTransport(real, new SimulatedTransport(), resolved.allowlist);
}

export type { EmailTransportKind };
