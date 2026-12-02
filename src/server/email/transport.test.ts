// Transports : simulé sans réseau, liste d'autorisation, repli sans clé, production, correspondance Resend (faux client).
import { afterEach, describe, expect, it, vi } from "vitest";

import { readEmailEnv } from "@/server/email/config";
import { getEmailTransport, getEmailTransportInfo, type OutgoingEmail } from "@/server/email/transport";
import { AllowlistTransport, isAllowlisted } from "@/server/email/transport-allowlist";
import { classifyResendError, type ResendClientLike, ResendTransport } from "@/server/email/transport-resend";
import { SimulatedTransport } from "@/server/email/transport-simulated";

const email = (to: string): OutgoingEmail => ({
  from: '"BLM" <envoi@mail.exemple.fr>',
  to,
  replyTo: "medo@exemple.fr",
  subject: "Objet",
  html: "<p>x</p>",
  text: "x",
  headers: { "List-Unsubscribe": "<https://x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
});
const KEY = { idempotencyKey: "batch:1" };

describe("transport simulé", () => {
  it("accepte tout sans réseau (fetch lève en test) et garde les messages en mémoire", async () => {
    const transport = new SimulatedTransport();
    const out = await transport.sendBatch([email("a@x.fr"), email("b@x.fr")], KEY);
    expect(out).toEqual([
      { status: "accepted", providerId: null, transport: "simulated" },
      { status: "accepted", providerId: null, transport: "simulated" },
    ]);
    expect(transport.sent).toHaveLength(2);
    expect(() => fetch("https://api.resend.com")).toThrow(/réseau interdit/);
  });
});

describe("mode et repli", () => {
  it("défaut simulé ; mode réel sans clé ou sans adresse d'envoi : repli simulé signalé", () => {
    expect(getEmailTransport({} as unknown as NodeJS.ProcessEnv)).toBeInstanceOf(SimulatedTransport);
    const env = { EMAIL_TRANSPORT: "resend" } as unknown as NodeJS.ProcessEnv;
    expect(getEmailTransport(env)).toBeInstanceOf(SimulatedTransport);
    expect(getEmailTransportInfo(env)).toMatchObject({
      isSimulated: true,
      isFallbackToSimulated: true,
      requestedMode: "resend",
    });
    expect(readEmailEnv({ EMAIL_TRANSPORT: "n'importe quoi" } as unknown as NodeJS.ProcessEnv).effectiveMode).toBe(
      "simulated",
    );
  });
  it("clé et adresse présentes : transport réel (client non construit tant qu'on n'envoie pas)", () => {
    const env = {
      EMAIL_TRANSPORT: "resend",
      RESEND_API_KEY: "re_x",
      EMAIL_FROM_ADDRESS: "envoi@mail.fr",
    } as unknown as NodeJS.ProcessEnv;
    expect(getEmailTransport(env)).toBeInstanceOf(ResendTransport);
    expect(getEmailTransportInfo(env).isSimulated).toBe(false);
  });
  it("allowlist refusé en production (erreur, pas de repli)", () => {
    const env = {
      EMAIL_TRANSPORT: "allowlist",
      RESEND_API_KEY: "re_x",
      EMAIL_FROM_ADDRESS: "e@m.fr",
      NODE_ENV: "production",
    } as unknown as NodeJS.ProcessEnv;
    expect(() => getEmailTransport(env)).toThrow(/production/);
  });
});

describe("liste d'autorisation", () => {
  it("adresses exactes ou @domaine, insensible à la casse", () => {
    const list = ["ami@exemple.fr", "@interne.fr"];
    expect(isAllowlisted("AMI@exemple.fr", list)).toBe(true);
    expect(isAllowlisted("quelquun@interne.fr", list)).toBe(true);
    expect(isAllowlisted("quelquun@pas-interne.fr", list)).toBe(false);
    expect(isAllowlisted("autre@exemple.fr", list)).toBe(false);
    expect(isAllowlisted("x@evil-interne.fr", ["@interne.fr"])).toBe(false);
  });

  it("l'autorisé part en réel, tout autre est simulé ; ordre des résultats conservé", async () => {
    const real = new SimulatedTransport();
    const simulated = new SimulatedTransport();
    const realSpy = vi
      .spyOn(real, "sendBatch")
      .mockResolvedValue([{ status: "accepted", providerId: "re_1", transport: "resend" }]);
    const transport = new AllowlistTransport(real, simulated, ["ok@exemple.fr"]);
    const out = await transport.sendBatch([email("autre@exemple.fr"), email("ok@exemple.fr")], KEY);
    expect(out.map((o) => (o.status === "accepted" ? o.transport : o.status))).toEqual(["simulated", "resend"]);
    expect(realSpy.mock.calls[0]?.[0].map((e) => e.to)).toEqual(["ok@exemple.fr"]);
    expect(simulated.sent.map((s) => s.email.to)).toEqual(["autre@exemple.fr"]);
  });

  it("liste vide : tout est simulé, rien ne part en réel", async () => {
    const real = new SimulatedTransport();
    const transport = new AllowlistTransport(real, new SimulatedTransport(), []);
    await transport.sendBatch([email("a@x.fr")], KEY);
    await transport.sendOne(email("b@x.fr"), KEY);
    expect(real.sent).toHaveLength(0);
  });
});

describe("Resend (faux client, aucun réseau)", () => {
  function fakeClient(): ResendClientLike & {
    batch: { send: ReturnType<typeof vi.fn> };
    emails: { send: ReturnType<typeof vi.fn> };
  } {
    return {
      batch: { send: vi.fn().mockResolvedValue({ data: { data: [{ id: "re_1" }, { id: "re_2" }] }, error: null }) },
      emails: { send: vi.fn().mockResolvedValue({ data: { id: "re_9" }, error: null }) },
    };
  }

  it("envoi groupé : champs, en-têtes et clé d'idempotence transmis ; identifiants rapprochés dans l'ordre", async () => {
    const client = fakeClient();
    const out = await new ResendTransport("re_key", client).sendBatch([email("a@x.fr"), email("b@x.fr")], KEY);
    expect(out).toEqual([
      { status: "accepted", providerId: "re_1", transport: "resend" },
      { status: "accepted", providerId: "re_2", transport: "resend" },
    ]);
    const [payload, options] = client.batch.send.mock.calls[0] ?? [];
    expect(options).toEqual({ idempotencyKey: "batch:1" });
    expect(payload[0]).toEqual({
      from: '"BLM" <envoi@mail.exemple.fr>',
      to: ["a@x.fr"],
      subject: "Objet",
      html: "<p>x</p>",
      text: "x",
      replyTo: "medo@exemple.fr",
      headers: { "List-Unsubscribe": "<https://x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
  });

  it.each([
    [
      { statusCode: 429, name: "rate_limit_exceeded" },
      { status: "retryable", code: "rate_limited" },
    ],
    [
      { statusCode: 500, name: "internal_server_error" },
      { status: "retryable", code: "provider_unavailable" },
    ],
    [
      { statusCode: null, name: "application_error" },
      { status: "retryable", code: "provider_unavailable" },
    ],
    [
      { statusCode: 409, name: "concurrent_idempotent_requests" },
      { status: "retryable", code: "concurrent_request" },
    ],
    [
      { statusCode: 409, name: "invalid_idempotent_request" },
      { status: "rejected", code: "idempotency_conflict" },
    ],
    [
      { statusCode: 422, name: "validation_error" },
      { status: "rejected", code: "validation", scope: "batch" },
    ],
    [
      { statusCode: 403, name: "invalid_api_key" },
      { status: "rejected", code: "provider_auth", scope: "batch" },
    ],
  ] as const)("classe l'erreur %j", (error, expected) => {
    expect(classifyResendError(error)).toEqual(expected);
  });

  it("exception réseau : à retenter, sans fuite du message d'erreur", async () => {
    const client = fakeClient();
    client.batch.send.mockRejectedValue(new Error("connect ECONNRESET a@x.fr"));
    const out = await new ResendTransport("re_key", client).sendBatch([email("a@x.fr")], KEY);
    expect(out).toEqual([{ status: "retryable", code: "provider_unavailable" }]);
  });

  it("réponse incomplète : le message sans identifiant est à retenter", async () => {
    const client = fakeClient();
    client.batch.send.mockResolvedValue({ data: { data: [{ id: "re_1" }] }, error: null });
    const out = await new ResendTransport("re_key", client).sendBatch([email("a@x.fr"), email("b@x.fr")], KEY);
    expect(out[1]).toEqual({ status: "retryable", code: "bad_response" });
  });

  it("envoi unitaire avec sa clé", async () => {
    const client = fakeClient();
    const out = await new ResendTransport("re_key", client).sendOne(email("a@x.fr"), { idempotencyKey: "msg:7" });
    expect(out).toEqual({ status: "accepted", providerId: "re_9", transport: "resend" });
    expect(client.emails.send.mock.calls[0]?.[1]).toEqual({ idempotencyKey: "msg:7" });
  });
});

afterEach(() => vi.restoreAllMocks());
