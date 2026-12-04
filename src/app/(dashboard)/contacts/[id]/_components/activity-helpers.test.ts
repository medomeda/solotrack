import { describe, expect, it } from "vitest";

import type { ContactActivity } from "@/server/services/contact-types";

import {
  describeActivity,
  formatCaptureDelay,
  formatDayLabel,
  formatRelativeTime,
  groupActivitiesByDay,
  isLongText,
  mergeActivities,
  readQuizDetails,
} from "./activity-helpers";

function activity(overrides: Partial<ContactActivity> & { id: string }): ContactActivity {
  return {
    type: "note",
    content: null,
    metadata: null,
    authorName: null,
    createdAt: "2026-10-29T10:00:00.000Z",
    ...overrides,
  };
}

describe("describeActivity", () => {
  it("contact créé : origine lisible, neutre si inconnue", () => {
    const manual = describeActivity(activity({ id: "1", type: "contact_created", metadata: { origin: "manual" } }));
    expect(manual).toMatchObject({ family: "creation", label: "Contact créé", detail: "Saisie manuelle" });
    expect(describeActivity(activity({ id: "1", type: "contact_created", metadata: { origin: "api" } })).detail).toBe(
      "Via l'API",
    );
    expect(
      describeActivity(activity({ id: "1", type: "contact_created", metadata: { origin: "zapier" } })).detail,
    ).toBeNull();
    expect(describeActivity(activity({ id: "1", type: "contact_created" })).detail).toBeNull();
  });

  it("changement d'étape : « Étape : A → B », repli si noms absents", () => {
    const view = describeActivity(
      activity({ id: "1", type: "stage_changed", metadata: { fromStageName: "Nouveau", toStageName: "Contacté" } }),
    );
    expect(view).toMatchObject({
      family: "stage",
      label: "Étape : Nouveau → Contacté",
      values: ["Nouveau", "Contacté"],
    });
    expect(
      describeActivity(activity({ id: "1", type: "stage_changed", metadata: { toStageName: "Gagné" } })).label,
    ).toBe("Étape : Gagné");
    expect(describeActivity(activity({ id: "1", type: "stage_changed", metadata: {} })).label).toBe("Étape modifiée");
  });

  it("étiquettes ajoutée et retirée", () => {
    const added = describeActivity(
      activity({ id: "1", type: "tag_added", metadata: { tagId: "t", tagName: "Chaud" } }),
    );
    expect(added).toMatchObject({ family: "tag", label: "Étiquette ajoutée : Chaud", values: ["Chaud"] });
    const removed = describeActivity(activity({ id: "1", type: "tag_removed", metadata: { tagName: "Chaud" } }));
    expect(removed.label).toBe("Étiquette retirée : Chaud");
    expect(describeActivity(activity({ id: "1", type: "tag_added" })).label).toBe("Étiquette ajoutée");
  });

  it("note : texte conservé tel quel (retours à la ligne), vide ignoré", () => {
    expect(describeActivity(activity({ id: "1", content: "ligne 1\nligne 2" })).body).toBe("ligne 1\nligne 2");
    expect(describeActivity(activity({ id: "1", content: "   " })).body).toBeNull();
  });

  it("note de séance : famille et libellé propres, texte conservé", () => {
    const view = describeActivity(activity({ id: "1", content: "Objectif : tarifs", metadata: { kind: "session" } }));
    expect(view).toMatchObject({ family: "session", label: "Note de séance", body: "Objectif : tarifs" });
    expect(describeActivity(activity({ id: "1", content: "x", metadata: { kind: "autre" } })).family).toBe("note");
  });

  it("types futurs reconnus, type inconnu dégradé proprement", () => {
    expect(
      describeActivity(activity({ id: "1", type: "email_sent", metadata: { subject: "Bienvenue" } })),
    ).toMatchObject({
      family: "email",
      detail: "Bienvenue",
    });
    expect(describeActivity(activity({ id: "1", type: "appointment_booked" })).family).toBe("appointment");
    expect(describeActivity(activity({ id: "1", type: "purchase" })).family).toBe("purchase");
    expect(describeActivity(activity({ id: "1", type: "quiz_completed" })).family).toBe("quiz");
    expect(describeActivity(activity({ id: "1", type: "call" })).family).toBe("call");
    const unknown = describeActivity(activity({ id: "1", type: "teleportation", metadata: { x: 1 } }));
    expect(unknown).toMatchObject({ family: "unknown", label: "Activité", body: null });
  });

  it("metadata aux types inattendus : ignorée sans planter", () => {
    const view = describeActivity(
      activity({ id: "1", type: "stage_changed", metadata: { fromStageName: 42, toStageName: null } }),
    );
    expect(view.label).toBe("Étape modifiée");
  });
});

describe("Activité quiz_completed (épic 2.1)", () => {
  // Forme écrite par completeQuizSubmission (src/server/services/public-quiz.ts)
  const metadata = {
    quizId: "q",
    quizTitle: "Talent Impact",
    versionId: "v",
    versionNumber: 2,
    submissionId: "s",
    profileId: "p",
    profileName: "Bâtisseuse",
    answers: [
      { question: "Votre force ?", answer: "Construire" },
      { question: "Votre rythme ?", answer: "Régulier" },
    ],
    heardFrom: "Instagram",
    utm: { source: "facebook", medium: "social", campaign: null, term: null, content: "story" },
    referrerHost: "l.facebook.com",
    consent: { given: true, at: "2026-11-28T10:00:00.000Z", textVersion: 1, text: "J'accepte…" },
  };

  it("« Quiz complété : <quiz> — profil <X> », famille quiz, détail dépliable", () => {
    const view = describeActivity(activity({ id: "1", type: "quiz_completed", metadata }));
    expect(view).toMatchObject({
      family: "quiz",
      label: "Quiz complété : Talent Impact — profil Bâtisseuse",
      prefix: "Quiz complété :",
      values: ["Talent Impact", "Bâtisseuse"],
      separator: " — profil ",
    });
    expect(view.quiz).toEqual({
      answers: metadata.answers,
      heardFrom: "Instagram",
      utm: [
        { label: "Source", value: "facebook" },
        { label: "Support", value: "social" },
        { label: "Contenu", value: "story" },
      ],
      referrerHost: "l.facebook.com",
      hasConsent: true,
      // Activité du 28/11 (avant la refonte) : ni points, ni champs complémentaires, ni moment de capture
      profileScores: [],
      score: null,
      extraFields: [],
      captureMoment: null,
      // Activité antérieure à 2.5 : canal relu depuis utm.source, sans « déclaré »
      channel: { channel: "facebook", isDeclared: false, campaign: null },
    });
  });

  it("canal du passage : stocké en priorité, relu sinon, « déclaré » et campagne conservés", () => {
    expect(readQuizDetails({ ...metadata, channel: "instagram", channelDeclared: true })?.channel).toEqual({
      channel: "instagram",
      isDeclared: true,
      campaign: null,
    });
    expect(readQuizDetails({ ...metadata, channel: "whatsapp", utm: { campaign: "Lancement Juin" } })?.channel).toEqual(
      {
        channel: "whatsapp",
        isDeclared: false,
        campaign: "lancement-juin",
      },
    );
    expect(readQuizDetails({ answers: metadata.answers })?.channel.channel).toBe("direct");
  });

  it("Activité enrichie (ADR 005) : points par profil, champs complémentaires, moment de la capture", () => {
    const enriched = {
      ...metadata,
      profileScores: [
        { profileId: "p", profileName: "Bâtisseuse", points: 7 },
        { profileId: "p2", profileName: "Visionnaire", points: 1 },
      ],
      extraFields: [{ id: "f", label: "Votre objectif", value: "Changer de métier" }],
      captureMode: "after_result_optional",
      completedAt: "2026-11-29T10:00:00.000Z",
      capturedAt: "2026-11-29T10:03:20.000Z",
    };
    expect(readQuizDetails(enriched)).toMatchObject({
      profileScores: [
        { profileName: "Bâtisseuse", points: 7 },
        { profileName: "Visionnaire", points: 1 },
      ],
      extraFields: [{ label: "Votre objectif", value: "Changer de métier" }],
      captureMoment: "Après le résultat (formulaire facultatif), 3 min plus tard",
    });
    expect(readQuizDetails({ ...enriched, captureMode: "before_result" })?.captureMoment).toBe("Avant le résultat");
    expect(
      readQuizDetails({ ...enriched, captureMode: "after_result_required", capturedAt: null })?.captureMoment,
    ).toBe("Après le résultat (formulaire obligatoire)");
    // Seuls des éléments nouveaux suffisent à rendre le détail dépliable
    expect(readQuizDetails({ captureMode: "before_result" })).not.toBeNull();
  });

  it("formatCaptureDelay : minutes, heures, dates absentes ou incohérentes", () => {
    const at = "2026-11-29T10:00:00.000Z";
    expect(formatCaptureDelay(at, "2026-11-29T10:00:30.000Z")).toBe("moins d'une minute plus tard");
    expect(formatCaptureDelay(at, "2026-11-29T10:45:00.000Z")).toBe("45 min plus tard");
    expect(formatCaptureDelay(at, "2026-11-29T12:00:00.000Z")).toBe("2 h plus tard");
    expect(formatCaptureDelay(at, "2026-11-29T12:05:00.000Z")).toBe("2 h 05 plus tard");
    expect(formatCaptureDelay(at, "2026-11-29T09:00:00.000Z")).toBeNull();
    expect(formatCaptureDelay(null, at)).toBeNull();
    expect(formatCaptureDelay("pas une date", at)).toBeNull();
  });

  it("lecture défensive : metadata absente ou partielle = libellé seul, jamais d'erreur", () => {
    const bare = describeActivity(activity({ id: "1", type: "quiz_completed" }));
    expect(bare).toMatchObject({ label: "Quiz complété", values: [], quiz: null });
    const noProfile = describeActivity(
      activity({ id: "1", type: "quiz_completed", metadata: { quizTitle: "Talent" } }),
    );
    expect(noProfile).toMatchObject({ label: "Quiz complété : Talent", values: ["Talent"], quiz: null });
    const noTitle = describeActivity(activity({ id: "1", type: "quiz_completed", metadata: { profileName: "X" } }));
    expect(noTitle).toMatchObject({ label: "Quiz complété — profil X", values: [] });
  });

  it("Activité en mode plages (ADR 006) : score ; sans scoringMode ou mal formé : lu comme mode profils", () => {
    const ranges = { ...metadata, scoringMode: "ranges", totalScore: 24, maxScore: 40, profileScores: [] };
    expect(readQuizDetails(ranges)).toMatchObject({ score: { total: 24, max: 40 }, profileScores: [] });
    // Activité antérieure : pas de scoringMode, un total isolé n'est pas un score
    expect(readQuizDetails({ ...metadata, totalScore: 24, maxScore: 40 })?.score).toBeNull();
    expect(
      readQuizDetails({ ...metadata, scoringMode: "profiles", totalScore: null, maxScore: null })?.score,
    ).toBeNull();
    expect(readQuizDetails({ ...ranges, totalScore: "24" })?.score).toBeNull();
    expect(readQuizDetails({ scoringMode: "ranges", totalScore: 3, maxScore: 9 })).toMatchObject({
      score: { total: 3, max: 9 },
    });
  });

  it("readQuizDetails ignore les entrées mal formées", () => {
    const details = readQuizDetails({
      answers: [{ question: "Q", answer: "R" }, { question: "Q" }, "texte", null, { question: 1, answer: "R" }],
      utm: "facebook",
      heardFrom: 12,
      consent: { given: "oui" },
    });
    expect(details).toEqual({
      answers: [{ question: "Q", answer: "R" }],
      heardFrom: null,
      utm: [],
      referrerHost: null,
      hasConsent: null,
      profileScores: [],
      score: null,
      extraFields: [],
      captureMoment: null,
      channel: { channel: "direct", isDeclared: false, campaign: null },
    });
    expect(
      readQuizDetails({
        profileScores: [{ profileName: "X", points: "7" }, { points: 2 }, null],
        extraFields: [{ label: "L" }, { label: "L", value: 3 }, "x"],
        captureMode: "inconnu",
      }),
    ).toBeNull();
    expect(readQuizDetails({ answers: "non" })).toBeNull();
    expect(readQuizDetails(null)).toBeNull();
  });

  it("contact créé par un quiz : origine « Quiz »", () => {
    const view = describeActivity(
      activity({ id: "1", type: "contact_created", metadata: { origin: "quiz", quizId: "q" } }),
    );
    expect(view).toMatchObject({ family: "creation", label: "Contact créé", detail: "Quiz" });
  });
});

describe("groupes de jours", () => {
  const now = new Date("2026-10-29T12:00:00.000Z");

  it("Aujourd'hui, Hier, puis date longue en français", () => {
    expect(formatDayLabel("2026-10-29", now)).toBe("Aujourd'hui");
    expect(formatDayLabel("2026-10-28", now)).toBe("Hier");
    expect(formatDayLabel("2026-10-21", now)).toBe("Mercredi 21 octobre 2026");
  });

  it("regroupe les Activités consécutives du même jour (fuseau Paris)", () => {
    const items = [
      activity({ id: "a", createdAt: "2026-10-29T09:00:00.000Z" }),
      activity({ id: "b", createdAt: "2026-10-29T07:00:00.000Z" }),
      activity({ id: "c", createdAt: "2026-10-28T20:00:00.000Z" }),
      activity({ id: "d", createdAt: "2026-10-01T08:00:00.000Z" }),
    ];
    const groups = groupActivitiesByDay(items, now);
    expect(groups.map((group) => [group.label, group.items.map((item) => item.id)])).toEqual([
      ["Aujourd'hui", ["a", "b"]],
      ["Hier", ["c"]],
      ["Jeudi 1 octobre 2026", ["d"]],
    ]);
  });

  it("une Activité à 23 h 30 UTC appartient au jour suivant à Paris", () => {
    const groups = groupActivitiesByDay([activity({ id: "a", createdAt: "2026-10-28T23:30:00.000Z" })], now);
    expect(groups[0]?.label).toBe("Aujourd'hui");
  });

  it("liste vide : aucun groupe", () => {
    expect(groupActivitiesByDay([], now)).toEqual([]);
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-10-29T12:00:00.000Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const MIN = 60_000;
  const DAY = 86_400_000;

  it("échelle française", () => {
    expect(formatRelativeTime(ago(10_000), now)).toBe("à l'instant");
    expect(formatRelativeTime(ago(5 * MIN), now)).toBe("il y a 5 minutes");
    expect(formatRelativeTime(ago(3 * 60 * MIN), now)).toBe("il y a 3 heures");
    expect(formatRelativeTime(ago(DAY), now)).toBe("hier");
    expect(formatRelativeTime(ago(2 * DAY), now)).toBe("avant-hier");
    expect(formatRelativeTime(ago(3 * DAY), now)).toBe("il y a 3 jours");
    expect(formatRelativeTime(ago(14 * DAY), now)).toBe("il y a 2 semaines");
    expect(formatRelativeTime(ago(90 * DAY), now)).toBe("il y a 3 mois");
    expect(formatRelativeTime(ago(800 * DAY), now)).toBe("il y a 2 ans");
  });

  it("date dans le futur (horloge décalée) : « à l'instant »", () => {
    expect(formatRelativeTime(new Date(now.getTime() + 5 * MIN), now)).toBe("à l'instant");
  });
});

describe("mergeActivities et isLongText", () => {
  it("fusionne sans doublon, du plus récent au plus ancien", () => {
    const a = activity({ id: "a", createdAt: "2026-10-29T10:00:00.000Z" });
    const b = activity({ id: "b", createdAt: "2026-10-29T11:00:00.000Z" });
    const c = activity({ id: "c", createdAt: "2026-10-29T09:00:00.000Z" });
    expect(mergeActivities([a, c], [b, a]).map((item) => item.id)).toEqual(["b", "a", "c"]);
  });

  it("départage deux dates égales par identifiant décroissant", () => {
    const x = activity({ id: "x" });
    const y = activity({ id: "y" });
    expect(mergeActivities([x], [y]).map((item) => item.id)).toEqual(["y", "x"]);
  });

  it("note longue : plus de 360 caractères ou plus de 6 lignes", () => {
    expect(isLongText("court")).toBe(false);
    expect(isLongText("x".repeat(361))).toBe(true);
    expect(isLongText(Array.from({ length: 7 }, () => "l").join("\n"))).toBe(true);
  });
});

describe("Activités des e-mails et des Séquences (lot 3)", () => {
  it("email_sent : objet lu dans metadata.subject, sinon dans content (Activités déjà en base du lot 1)", () => {
    const legacy = describeActivity(
      activity({ id: "1", type: "email_sent", content: "Nos nouvelles", metadata: { campaignId: "c" } }),
    );
    expect(legacy).toMatchObject({ family: "email", label: "E-mail envoyé", detail: "Nos nouvelles" });
    const current = describeActivity(
      activity({ id: "2", type: "email_sent", content: "Ancien", metadata: { subject: "Bienvenue {{prenom}}" } }),
    );
    expect(current.detail).toBe("Bienvenue {{prenom}}");
    expect(describeActivity(activity({ id: "3", type: "email_sent" })).detail).toBeNull();
  });

  it("entrée et sortie de Séquence : nom de la Séquence, motif de sortie en français", () => {
    expect(
      describeActivity(activity({ id: "1", type: "sequence_entered", content: "Bienvenue quiz", metadata: {} })),
    ).toMatchObject({ family: "email", label: "Entrée dans la Séquence Bienvenue quiz", values: ["Bienvenue quiz"] });
    const exited = describeActivity(
      activity({
        id: "2",
        type: "sequence_exited",
        content: "Bienvenue quiz",
        metadata: { reason: "unknown_consent" },
      }),
    );
    expect(exited).toMatchObject({ label: "Sortie de la Séquence Bienvenue quiz", detail: "consentement inconnu" });
    expect(
      describeActivity(activity({ id: "3", type: "sequence_exited", content: "S", metadata: { reason: "completed" } }))
        .detail,
    ).toBe("terminée");
    expect(describeActivity(activity({ id: "4", type: "sequence_exited" }))).toMatchObject({
      label: "Sortie de la Séquence",
      detail: null,
    });
  });
});
