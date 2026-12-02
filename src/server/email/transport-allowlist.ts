import type { EmailTransport, OutgoingEmail, SendOptions, SendOutcome } from "@/server/email/transport-types";

/** Une adresse est autorisée si elle figure telle quelle dans la liste ou si son domaine est listé (`@domaine`). */
export function isAllowlisted(address: string, allowlist: readonly string[]): boolean {
  const normalized = address.trim().toLowerCase();
  return allowlist.some((entry) => (entry.startsWith("@") ? normalized.endsWith(entry) : normalized === entry));
}

/**
 * Mode « réel limité » (hors production) : seules les adresses autorisées reçoivent un vrai e-mail ; toutes les autres
 * sont SIMULÉES (jamais envoyées). Liste vide = tout simulé.
 */
export class AllowlistTransport implements EmailTransport {
  readonly kind = "allowlist" as const;
  readonly paceMs: number;

  constructor(
    private readonly real: EmailTransport,
    private readonly simulated: EmailTransport,
    private readonly allowlist: readonly string[],
  ) {
    this.paceMs = real.paceMs;
  }

  async sendBatch(emails: OutgoingEmail[], options: SendOptions): Promise<SendOutcome[]> {
    const outcomes = new Array<SendOutcome>(emails.length);
    const realIndexes: number[] = [];
    const simulatedIndexes: number[] = [];
    emails.forEach((email, index) => {
      (isAllowlisted(email.to, this.allowlist) ? realIndexes : simulatedIndexes).push(index);
    });
    if (simulatedIndexes.length > 0) {
      const results = await this.simulated.sendBatch(
        simulatedIndexes.map((index) => emails[index] as OutgoingEmail),
        options,
      );
      simulatedIndexes.forEach((index, position) => {
        outcomes[index] = results[position] as SendOutcome;
      });
    }
    if (realIndexes.length > 0) {
      const results = await this.real.sendBatch(
        realIndexes.map((index) => emails[index] as OutgoingEmail),
        options,
      );
      realIndexes.forEach((index, position) => {
        outcomes[index] = results[position] as SendOutcome;
      });
    }
    return outcomes;
  }

  sendOne(email: OutgoingEmail, options: SendOptions): Promise<SendOutcome> {
    return (isAllowlisted(email.to, this.allowlist) ? this.real : this.simulated).sendOne(email, options);
  }
}
