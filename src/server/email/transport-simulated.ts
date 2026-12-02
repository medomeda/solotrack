import type { EmailTransport, OutgoingEmail, SendOptions, SendOutcome } from "@/server/email/transport-types";

/**
 * Transport simulé (défaut local et tests) : AUCUN appel réseau. Accepte tout ; l'exécuteur conserve le message rendu
 * dans `email_messages.rendered` (consultable, purgé après 30 jours). `sent` garde les messages en mémoire pour les tests.
 */
export class SimulatedTransport implements EmailTransport {
  readonly kind = "simulated" as const;
  readonly paceMs = 0;
  readonly sent: Array<{ email: OutgoingEmail; idempotencyKey: string }> = [];

  async sendBatch(emails: OutgoingEmail[], options: SendOptions): Promise<SendOutcome[]> {
    return emails.map((email) => this.accept(email, options));
  }

  async sendOne(email: OutgoingEmail, options: SendOptions): Promise<SendOutcome> {
    return this.accept(email, options);
  }

  private accept(email: OutgoingEmail, options: SendOptions): SendOutcome {
    this.sent.push({ email, idempotencyKey: options.idempotencyKey });
    return { status: "accepted", providerId: null, transport: "simulated" };
  }
}
