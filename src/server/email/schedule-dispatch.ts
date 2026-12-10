/**
 * Exécution de la file juste après la réponse (`after()` de Next.js) : premier e-mail d'une Séquence « immédiate » après
 * une inscription (ADR 009 §2). Si `after` est indisponible (hors requête) ou interrompu, la tâche planifiée Coolify reprend
 * (idempotence de la file). Le workspace vient toujours du serveur (contexte de session ou quiz résolu), jamais du client.
 */
import { after } from "next/server";

import { log } from "@/lib/logger";
import { dispatchEmails } from "@/server/services/email-dispatch";

export function scheduleDispatch(workspaceId: string, deadlineMs?: number): void {
  const run = () =>
    dispatchEmails({ workspaceId, ...(deadlineMs ? { deadlineMs } : {}) }).catch((e: unknown) =>
      log("error", "email.dispatch.after_failed", { workspaceId, errorName: e instanceof Error ? e.name : "unknown" }),
    );
  try {
    after(run);
  } catch {
    void run();
  }
}
