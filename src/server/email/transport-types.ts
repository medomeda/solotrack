import type { EmailTransportKind } from "@/db/constants";

/** E-mail prêt à partir : tout est déjà rendu et assaini (aucun HTML libre n'arrive ici). */
export type OutgoingEmail = {
  /** Adresse d'envoi : `"Nom affiché" <adresse du domaine vérifié>`. */
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  /** `List-Unsubscribe`, `List-Unsubscribe-Post`. */
  headers: Record<string, string>;
};

/**
 * Résultat par message :
 * - `accepted` : pris en charge (`providerId` nul en simulé) ; `transport` = transport RÉELLEMENT utilisé (le mode liste d'autorisation en mélange deux) ;
 * - `retryable` : à retenter (429, 5xx, réseau, délai) ;
 * - `rejected` : définitif (4xx de validation). `scope: "batch"` = le lot entier a été refusé : l'exécuteur retente chaque message seul.
 */
export type SendOutcome =
  | { status: "accepted"; providerId: string | null; transport: EmailTransportKind }
  | { status: "retryable"; code: string }
  | { status: "rejected"; code: string; scope?: "batch" };

export type SendOptions = { idempotencyKey: string };

export interface EmailTransport {
  /** Mode du transport : le simulé n'attend pas, un transport réel respecte la cadence de l'API. */
  readonly kind: "simulated" | "allowlist" | "resend";
  /** Attente minimale (ms) entre deux appels réseau. */
  readonly paceMs: number;
  /** Au plus 100 e-mails ; renvoie un résultat par e-mail, dans le même ordre. */
  sendBatch(emails: OutgoingEmail[], options: SendOptions): Promise<SendOutcome[]>;
  sendOne(email: OutgoingEmail, options: SendOptions): Promise<SendOutcome>;
}
