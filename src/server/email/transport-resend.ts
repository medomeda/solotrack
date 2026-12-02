import { log } from "@/lib/logger";
import type { EmailTransport, OutgoingEmail, SendOptions, SendOutcome } from "@/server/email/transport-types";

/** Cadence : l'API Resend accepte 2 requêtes par seconde par défaut (à confirmer sur le plan souscrit). */
const RESEND_PACE_MS = 600;

type ResendError = { message?: string; statusCode: number | null; name?: string };
type ResendPayload = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers: Record<string, string>;
};
/** Sous-ensemble du SDK utilisé ici (permet d'injecter un faux client dans les tests, sans réseau). */
export type ResendClientLike = {
  batch: {
    send(
      payload: ResendPayload[],
      options: { idempotencyKey: string },
    ): Promise<{ data: { data: Array<{ id: string }> } | null; error: ResendError | null }>;
  };
  emails: {
    send(
      payload: ResendPayload,
      options: { idempotencyKey: string },
    ): Promise<{ data: { id: string } | null; error: ResendError | null }>;
  };
};

export function toResendPayload(email: OutgoingEmail): ResendPayload {
  return {
    from: email.from,
    to: [email.to],
    subject: email.subject,
    html: email.html,
    text: email.text,
    ...(email.replyTo ? { replyTo: email.replyTo } : {}),
    headers: email.headers,
  };
}

/**
 * Classe une erreur Resend en code GÉNÉRIQUE (jamais le message du fournisseur : il peut citer une adresse).
 * 429 et 5xx : à retenter ; 409 de contenu différent sous la même clé : conflit d'idempotence (jamais rejoué seul) ;
 * 409 concurrent : à retenter ; clé invalide ou accès refusé : refus définitif ; autre 4xx : validation.
 */
export function classifyResendError(error: ResendError): SendOutcome {
  const status = error.statusCode;
  if (status === 409) {
    return error.name === "concurrent_idempotent_requests"
      ? { status: "retryable", code: "concurrent_request" }
      : { status: "rejected", code: "idempotency_conflict" };
  }
  if (status === 429) return { status: "retryable", code: "rate_limited" };
  if (status === null || status >= 500) return { status: "retryable", code: "provider_unavailable" };
  if (status === 401 || status === 403) return { status: "rejected", code: "provider_auth", scope: "batch" };
  return { status: "rejected", code: "validation", scope: "batch" };
}

/** Transport réel : SDK Resend, envoi groupé (`POST /emails/batch`) avec clé d'idempotence. Client créé à la demande. */
export class ResendTransport implements EmailTransport {
  readonly kind = "resend" as const;
  readonly paceMs = RESEND_PACE_MS;
  private client: ResendClientLike | null;

  constructor(
    private readonly apiKey: string,
    client: ResendClientLike | null = null,
  ) {
    this.client = client;
  }

  private async getClient(): Promise<ResendClientLike> {
    if (!this.client) {
      const { Resend } = await import("resend");
      this.client = new Resend(this.apiKey) as unknown as ResendClientLike;
    }
    return this.client;
  }

  async sendBatch(emails: OutgoingEmail[], options: SendOptions): Promise<SendOutcome[]> {
    try {
      const client = await this.getClient();
      const response = await client.batch.send(emails.map(toResendPayload), { idempotencyKey: options.idempotencyKey });
      if (response.error) {
        const outcome = classifyResendError(response.error);
        return emails.map(() => outcome);
      }
      const ids = response.data?.data ?? [];
      return emails.map((_, index): SendOutcome => {
        const id = ids[index]?.id;
        return id
          ? { status: "accepted", providerId: id, transport: "resend" }
          : { status: "retryable", code: "bad_response" };
      });
    } catch (e) {
      log("error", "email.transport.resend_failed", { errorName: e instanceof Error ? e.name : "unknown" });
      return emails.map(() => ({ status: "retryable", code: "provider_unavailable" }));
    }
  }

  async sendOne(email: OutgoingEmail, options: SendOptions): Promise<SendOutcome> {
    try {
      const client = await this.getClient();
      const response = await client.emails.send(toResendPayload(email), { idempotencyKey: options.idempotencyKey });
      if (response.error) return classifyResendError(response.error);
      return response.data?.id
        ? { status: "accepted", providerId: response.data.id, transport: "resend" }
        : { status: "retryable", code: "bad_response" };
    } catch (e) {
      log("error", "email.transport.resend_failed", { errorName: e instanceof Error ? e.name : "unknown" });
      return { status: "retryable", code: "provider_unavailable" };
    }
  }
}
