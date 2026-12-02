// Consentement (ADR 008 §3) : transitions, désinscription idempotente, réabonnement, attestation en masse, isolation.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { consentAttestations, contacts, emailCampaigns, emailMessages, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import {
  attestConsent,
  previewAttestation,
  recordConsentInTx,
  resubscribeInTx,
  withdrawConsentInTx,
} from "@/server/services/consent";
import { updateContact } from "@/server/services/contacts";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

let ws: TestWorkspace;
let other: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("cons");
  other = await createTestWorkspace("cons-b");
});
afterEach(cleanup);

const ctxOf = (w: TestWorkspace) => ({ workspaceId: w.workspaceId, userId: w.userId });
const record = (contactId: string, at: Date, extra: Partial<Parameters<typeof recordConsentInTx>[3]> = {}) =>
  db.transaction((tx) =>
    recordConsentInTx(tx, ctxOf(ws), contactId, { method: "api", at, source: "Formulaire", ...extra }),
  );
const rowOf = async (id: string) => (await db.select().from(contacts).where(eq(contacts.id, id)))[0];
const activitiesOf = async (id: string, type?: string) =>
  (await db.select().from(interactions).where(eq(interactions.contactId, id))).filter((a) => !type || a.type === type);
const past = (days: number) => new Date(Date.now() - days * 86_400_000);

describe("recordConsentInTx : transitions", () => {
  it("unknown -> granted : preuve écrite, Activité consent_recorded", async () => {
    const { id } = await insertTestContact(ws);
    expect(await record(id, past(1), { method: "quiz", textVersion: 3 })).toBe("granted");
    expect(await rowOf(id)).toMatchObject({
      consentStatus: "granted",
      consentSource: "Formulaire",
      consentTextVersion: 3,
    });
    const [activity] = await activitiesOf(id, "consent_recorded");
    expect(activity?.metadata).toMatchObject({ method: "quiz", source: "Formulaire", textVersion: 3 });
  });

  it("déjà valide : aucun changement ni nouvelle Activité (preuve d'origine conservée)", async () => {
    const { id } = await insertTestContact(ws);
    await record(id, past(10));
    expect(await record(id, past(1), { source: "Autre" })).toBe("unchanged");
    expect((await rowOf(id))?.consentSource).toBe("Formulaire");
    expect(await activitiesOf(id, "consent_recorded")).toHaveLength(1);
  });

  it("date future : refusée, rien écrit", async () => {
    const { id } = await insertTestContact(ws);
    expect(await record(id, new Date(Date.now() + 3_600_000))).toBe("refused_future");
    expect((await rowOf(id))?.consentStatus).toBe("unknown");
  });

  it("porte fermée (gated) : preuve écrite, statut inchangé, Activité gated ; jamais d'écrasement", async () => {
    const { id } = await insertTestContact(ws);
    expect(await record(id, past(2), { method: "quiz", gated: true })).toBe("proof_only");
    const row = await rowOf(id);
    expect(row).toMatchObject({ consentStatus: "unknown", consentSource: "Formulaire" });
    expect(row?.consentAt).toBeInstanceOf(Date);
    expect((await activitiesOf(id, "consent_recorded"))[0]?.metadata).toMatchObject({ gated: true });
    // seconde capture sous l'ancien texte : preuve déjà là, rien de plus
    expect(await record(id, past(1), { method: "quiz", gated: true, source: "Autre" })).toBe("unchanged");
    expect(await activitiesOf(id, "consent_recorded")).toHaveLength(1);
  });

  describe("après désinscription", () => {
    async function withdrawnContact(reason: "link" | "complaint" = "link") {
      const { id } = await insertTestContact(ws);
      await record(id, past(30));
      await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, reason));
      return id;
    }

    it("nouveau consentement explicite postérieur : redevient valide, colonnes de retrait effacées", async () => {
      const id = await withdrawnContact();
      expect(await record(id, new Date(Date.now() + 1000), { method: "quiz" })).toBe("granted");
      expect(await rowOf(id)).toMatchObject({
        consentStatus: "granted",
        consentWithdrawnAt: null,
        consentWithdrawnReason: null,
      });
    });

    it("consentement antérieur ou égal au retrait : refusé", async () => {
      const id = await withdrawnContact();
      expect(await record(id, past(5), { method: "quiz" })).toBe("refused_before_withdrawal");
      expect((await rowOf(id))?.consentStatus).toBe("withdrawn");
    });

    it("une plainte n'interdit pas un NOUVEAU consentement explicite (case cochée postérieure)", async () => {
      const id = await withdrawnContact("complaint");
      expect(await record(id, new Date(Date.now() + 1000), { method: "quiz" })).toBe("granted");
    });

    it("l'API (POST /api/contacts, éditeur) ne remet JAMAIS un Désinscrit à valide, même avec une date postérieure (PRD §4.5)", async () => {
      const id = await withdrawnContact();
      expect(await record(id, new Date(Date.now() + 1000), { method: "api" })).toBe("refused_withdrawn");
      expect(await rowOf(id)).toMatchObject({ consentStatus: "withdrawn", consentWithdrawnReason: "link" });
      const afterComplaint = await withdrawnContact("complaint");
      expect(await record(afterComplaint, new Date(Date.now() + 1000), { method: "api" })).toBe("refused_withdrawn");
      expect((await rowOf(afterComplaint))?.consentStatus).toBe("withdrawn");
    });

    it("attestation, import ou case décochée : jamais de retour à valide", async () => {
      const id = await withdrawnContact();
      expect(await record(id, new Date(Date.now() + 1000), { method: "attested" })).toBe("refused_withdrawn");
      expect((await rowOf(id))?.consentStatus).toBe("withdrawn");
      // case décochée : l'appelant n'appelle jamais recordConsentInTx ; sans appel, rien ne change
    });
  });
});

describe("withdrawConsentInTx", () => {
  it("idempotente : une seule Activité, envois en attente annulés, message d'origine daté", async () => {
    const { id } = await insertTestContact(ws);
    await record(id, past(3));
    const [campaign] = await db
      .insert(emailCampaigns)
      .values({ workspaceId: ws.workspaceId, name: "C" })
      .returning({ id: emailCampaigns.id });
    const [message] = await db
      .insert(emailMessages)
      .values({
        workspaceId: ws.workspaceId,
        campaignId: campaign?.id as string,
        contactId: id,
        dedupeKey: `campaign:${campaign?.id}:${id}`,
      })
      .returning({ id: emailMessages.id });

    const first = await db.transaction((tx) =>
      withdrawConsentInTx(tx, ws.workspaceId, id, "link", { messageId: message?.id, campaignId: campaign?.id }),
    );
    const second = await db.transaction((tx) =>
      withdrawConsentInTx(tx, ws.workspaceId, id, "link", { messageId: message?.id }),
    );
    expect([first.changed, second.changed]).toEqual([true, false]);
    expect(await activitiesOf(id, "email_unsubscribed")).toHaveLength(1);
    const [row] = await db
      .select()
      .from(emailMessages)
      .where(eq(emailMessages.id, message?.id as string));
    expect(row).toMatchObject({ status: "cancelled", skipReason: "unsubscribed" });
    expect(row?.unsubscribedAt).toBeInstanceOf(Date);
    expect(await rowOf(id)).toMatchObject({ consentStatus: "withdrawn", consentWithdrawnReason: "link" });
  });

  it("unknown -> withdrawn : un refus s'enregistre même sans consentement connu", async () => {
    const { id } = await insertTestContact(ws);
    expect((await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, "one_click"))).changed).toBe(true);
    expect((await rowOf(id))?.consentWithdrawnReason).toBe("one_click");
  });

  it("une plainte après un retrait par lien durcit le motif (plus de réabonnement par le lien)", async () => {
    const { id } = await insertTestContact(ws);
    await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, "link"));
    expect((await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, "complaint"))).changed).toBe(true);
    expect((await rowOf(id))?.consentWithdrawnReason).toBe("complaint");
    expect(await db.transaction((tx) => resubscribeInTx(tx, ws.workspaceId, id))).toBe("refused_complaint");
  });

  it("ne touche jamais un contact d'un autre workspace", async () => {
    const { id } = await insertTestContact(other);
    const result = await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, "link"));
    expect(result.changed).toBe(false);
    expect((await rowOf(id))?.consentStatus).toBe("unknown");
  });
});

describe("resubscribeInTx", () => {
  it("se réabonner : valide, source dédiée, Activité ; sans effet si non désinscrit", async () => {
    const { id } = await insertTestContact(ws);
    expect(await db.transaction((tx) => resubscribeInTx(tx, ws.workspaceId, id))).toBe("unchanged");
    await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, "link"));
    expect(await db.transaction((tx) => resubscribeInTx(tx, ws.workspaceId, id))).toBe("resubscribed");
    expect(await rowOf(id)).toMatchObject({
      consentStatus: "granted",
      consentSource: "Réabonnement (lien de désinscription)",
      consentWithdrawnAt: null,
    });
    expect(await activitiesOf(id, "email_resubscribed")).toHaveLength(1);
  });

  it("ne rend pas la joignabilité", async () => {
    const { id } = await insertTestContact(ws);
    await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, id, "link"));
    await db.update(contacts).set({ unreachableAt: new Date() }).where(eq(contacts.id, id));
    await db.transaction((tx) => resubscribeInTx(tx, ws.workspaceId, id));
    expect((await rowOf(id))?.unreachableAt).toBeInstanceOf(Date);
  });
});

describe("changement d'adresse", () => {
  it("remet unreachable_at à NULL, sans toucher au consentement", async () => {
    const { id } = await insertTestContact(ws);
    await record(id, past(1));
    await db.update(contacts).set({ unreachableAt: new Date() }).where(eq(contacts.id, id));
    const result = await updateContact(ws.ctx(), id, { email: `nouvelle-${Date.now()}@test.invalid` });
    expect(result.success).toBe(true);
    expect(await rowOf(id)).toMatchObject({ unreachableAt: null, consentStatus: "granted" });
  });

  it("même adresse ou autre champ : injoignable conservé", async () => {
    const { id } = await insertTestContact(ws);
    await db.update(contacts).set({ unreachableAt: new Date() }).where(eq(contacts.id, id));
    await updateContact(ws.ctx(), id, { firstName: "Awa" });
    expect((await rowOf(id))?.unreachableAt).toBeInstanceOf(Date);
  });
});

describe("attestation en masse", () => {
  async function seed() {
    const unknown1 = await insertTestContact(ws);
    const unknown2 = await insertTestContact(ws);
    const granted = await insertTestContact(ws);
    const withdrawn = await insertTestContact(ws);
    await record(granted.id, past(40));
    await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, withdrawn.id, "link"));
    const foreign = await insertTestContact(other);
    return { unknown1, unknown2, granted, withdrawn, foreign };
  }
  const scopeOf = (ids: string[]) => ({ kind: "ids" as const, ids });
  const base = { proofReference: "Export de l'ancien outil du 12/03/2024", acknowledged: true as const };

  it("aperçu : décompte par état, texte exact", async () => {
    const s = await seed();
    const preview = await previewAttestation(ws.ctx(), {
      scope: scopeOf([s.unknown1.id, s.granted.id, s.withdrawn.id, s.foreign.id]),
    });
    expect(preview).toMatchObject({
      success: true,
      data: { matched: 3, willBecomeValid: 1, alreadyValid: 1, withdrawn: 1, statementVersion: 1 },
    });
    expect(preview.success && preview.data.statementText).toContain("J'atteste");
  });

  it("passe les inconnus à valide, ignore valides et désinscrits, une Activité par contact, pièce conservée", async () => {
    const s = await seed();
    const grantedBefore = await rowOf(s.granted.id);
    const result = await attestConsent(ws.ctx(), {
      ...base,
      scope: scopeOf([s.unknown1.id, s.unknown2.id, s.granted.id, s.withdrawn.id]),
      expectedCount: 2,
    });
    expect(result).toMatchObject({ success: true, data: { contactCount: 2, skippedValid: 1, skippedWithdrawn: 1 } });
    if (!result.success) return;

    expect(await rowOf(s.unknown1.id)).toMatchObject({
      consentStatus: "granted",
      consentSource: "Import attesté",
      consentAttestationId: result.data.attestationId,
    });
    expect((await rowOf(s.withdrawn.id))?.consentStatus).toBe("withdrawn");
    expect(await rowOf(s.granted.id)).toMatchObject({
      consentSource: grantedBefore?.consentSource,
      consentAttestationId: null,
    });
    for (const c of [s.unknown1, s.unknown2]) {
      const [activity] = await activitiesOf(c.id, "consent_recorded");
      expect(activity?.metadata).toMatchObject({ method: "attested", attestationId: result.data.attestationId });
    }
    expect(await activitiesOf(s.withdrawn.id, "consent_recorded")).toHaveLength(0);

    const [attestation] = await db
      .select()
      .from(consentAttestations)
      .where(eq(consentAttestations.id, result.data.attestationId));
    expect(attestation).toMatchObject({
      workspaceId: ws.workspaceId,
      createdBy: ws.userId,
      contactCount: 2,
      proofReference: base.proofReference,
      statementVersion: 1,
    });
    expect(attestation?.statementText).toContain("accord que je peux prouver");
  });

  it("conserve la preuve existante d'un contact inconnu (consent_at déjà posé)", async () => {
    const { id } = await insertTestContact(ws);
    const at = past(100);
    await db.update(contacts).set({ consentAt: at, consentSource: "Quiz : ancien" }).where(eq(contacts.id, id));
    await attestConsent(ws.ctx(), { ...base, scope: scopeOf([id]), expectedCount: 1 });
    const row = await rowOf(id);
    expect(row).toMatchObject({ consentStatus: "granted", consentSource: "Quiz : ancien" });
    expect(row?.consentAt?.getTime()).toBe(at.getTime());
  });

  it("décompte attendu différent : refus, rien écrit", async () => {
    const s = await seed();
    const result = await attestConsent(ws.ctx(), {
      ...base,
      scope: scopeOf([s.unknown1.id, s.unknown2.id]),
      expectedCount: 1,
    });
    expect(result).toMatchObject({ success: false, code: "VALIDATION", details: { currentCount: 2 } });
    expect((await rowOf(s.unknown1.id))?.consentStatus).toBe("unknown");
    expect(
      await db.select().from(consentAttestations).where(eq(consentAttestations.workspaceId, ws.workspaceId)),
    ).toHaveLength(0);
  });

  it("filtre : tous les résultats ; un contact d'un autre workspace n'est jamais touché", async () => {
    const s = await seed();
    const result = await attestConsent(ws.ctx(), {
      ...base,
      scope: {
        kind: "filter" as const,
        query: {
          q: "",
          types: [],
          stageIds: [],
          sourceIds: [],
          channels: [],
          marketing: [],
          tagIds: [],
          noTag: false,
          createdFrom: null,
          createdWithinDays: null,
          createdTo: null,
        },
        expectedCount: 4,
      },
      expectedCount: 2,
    });
    expect(result.success).toBe(true);
    expect((await rowOf(s.foreign.id))?.consentStatus).toBe("unknown");
    const foreignActivities = await db
      .select()
      .from(interactions)
      .where(and(eq(interactions.workspaceId, other.workspaceId), eq(interactions.type, "consent_recorded")));
    expect(foreignActivities).toHaveLength(0);
  });

  it("identifiants d'un autre workspace seulement : NOT_FOUND", async () => {
    const foreign = await insertTestContact(other);
    const result = await attestConsent(ws.ctx(), { ...base, scope: scopeOf([foreign.id]), expectedCount: 1 });
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect((await rowOf(foreign.id))?.consentStatus).toBe("unknown");
  });
});
