/**
 * Formulaire de capture côté navigateur (retour immédiat) : traduit les saisies en coordonnées, puis applique
 * `validateCaptureInput`, la validation PARTAGÉE avec le serveur (ADR 005 §4) ; le serveur revalide tout.
 * Fonctions pures, testées sans navigateur.
 */
import {
  type CaptureContactData,
  type CaptureContactInput,
  type CaptureIssue,
  type PublicQuizCapture,
  validateCaptureInput,
} from "@/lib/quiz-engine";
import type { QuizCaptureMode } from "@/server/schemas/quiz-content";

/** Valeur interne du choix « Autre » (jamais envoyée telle quelle : on envoie le texte précisé). */
export const OTHER_CHOICE = "__autre__";

export type CaptureValues = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  consent: boolean;
  heardFromChoice: string;
  heardFromOther: string;
  /** Valeur de chaque champ complémentaire : `{ [fieldId]: valeur }`. */
  extra: Record<string, string>;
};

/** Clé d'erreur d'un champ du formulaire ; `extra:<id>` pour un champ complémentaire. */
export type CaptureErrorKey =
  | "email"
  | "firstName"
  | "lastName"
  | "phone"
  | "heardFrom"
  | "heardFromOther"
  | `extra:${string}`;

export type CaptureErrors = Partial<Record<CaptureErrorKey, string>>;

/** Coordonnées prêtes à l'envoi (bloc `contact` de la route publique) : seuls les champs renseignés sont présents. */
export type ContactPayload = {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  consent: boolean;
  heardFrom?: string;
  extraFields?: { fieldId: string; value: string }[];
};

export type CaptureOutcome = { ok: true; contact: ContactPayload } | { ok: false; errors: CaptureErrors };

export function emptyCaptureValues(): CaptureValues {
  return {
    email: "",
    firstName: "",
    lastName: "",
    phone: "",
    consent: false,
    heardFromChoice: "",
    heardFromOther: "",
    extra: {},
  };
}

/** Saisies → coordonnées brutes : un champ masqué n'est jamais transmis, « Autre » devient le texte précisé. */
export function toCaptureInput(values: CaptureValues, capture: PublicQuizCapture): CaptureContactInput {
  const input: CaptureContactInput = { email: values.email, consent: values.consent };
  for (const key of ["firstName", "lastName", "phone"] as const) {
    if (capture.fields[key] !== "hidden" && values[key].trim() !== "") input[key] = values[key];
  }
  if (capture.heardFrom.enabled && values.heardFromChoice) {
    const heardFrom = values.heardFromChoice === OTHER_CHOICE ? values.heardFromOther : values.heardFromChoice;
    if (heardFrom.trim() !== "") input.heardFrom = heardFrom;
  }
  const extraFields = capture.extraFields.flatMap((field) => {
    const value = values.extra[field.id] ?? "";
    return value.trim() === "" ? [] : [{ fieldId: field.id, value }];
  });
  if (extraFields.length > 0) input.extraFields = extraFields;
  return input;
}

/** Coordonnées normalisées (e-mail compris) → corps envoyé ; les valeurs nulles sont omises. */
export function toContactPayload(data: CaptureContactData): ContactPayload {
  return {
    email: data.email,
    consent: data.consent,
    ...(data.firstName ? { firstName: data.firstName } : {}),
    ...(data.lastName ? { lastName: data.lastName } : {}),
    ...(data.phone ? { phone: data.phone } : {}),
    ...(data.heardFrom ? { heardFrom: data.heardFrom } : {}),
    ...(data.extraFields.length > 0
      ? { extraFields: data.extraFields.map((field) => ({ fieldId: field.id, value: field.value })) }
      : {}),
  };
}

function errorKeyOf(issue: CaptureIssue, values: CaptureValues): CaptureErrorKey {
  if (issue.field === "extraField") return `extra:${issue.fieldId ?? ""}`;
  if (issue.field === "heardFrom") return values.heardFromChoice === OTHER_CHOICE ? "heardFromOther" : "heardFrom";
  return issue.field;
}

/** Ordre des champs à l'écran : sert à placer le focus sur le premier champ en erreur. */
export function fieldOrder(capture: PublicQuizCapture): CaptureErrorKey[] {
  return [
    "firstName",
    "lastName",
    "email",
    "phone",
    ...capture.extraFields.map((field): CaptureErrorKey => `extra:${field.id}`),
    "heardFrom",
    "heardFromOther",
  ];
}

export function validateCapture(values: CaptureValues, capture: PublicQuizCapture): CaptureOutcome {
  const outcome = validateCaptureInput(capture, toCaptureInput(values, capture));
  if (outcome.ok) return { ok: true, contact: toContactPayload(outcome.data) };
  const errors: CaptureErrors = {};
  for (const issue of outcome.issues) {
    const key = errorKeyOf(issue, values);
    // Avant le résultat, l'e-mail est la condition pour découvrir son profil : on le dit
    const message =
      issue.field === "email" && issue.code === "REQUIRED" && capture.mode === "before_result"
        ? "Indiquez votre adresse e-mail pour découvrir votre profil."
        : issue.message;
    errors[key] ??= message;
  }
  return { ok: false, errors };
}

/** Textes de l'écran selon le moment de la capture. */
export type CaptureCopy = {
  heading: string;
  intro: string;
  submitLabel: string;
  submittingLabel: string;
  consentHint: string;
};

export function captureCopyOf(mode: QuizCaptureMode): CaptureCopy {
  switch (mode) {
    case "before_result":
      return {
        heading: "Dernière étape avant votre profil",
        intro: "",
        submitLabel: "Découvrir mon profil",
        submittingLabel: "Analyse de vos réponses…",
        consentHint: "Facultatif : sans cette case, vous recevez tout de même votre profil.",
      };
    case "after_result_required":
      return {
        heading: "Découvrez la suite de votre résultat",
        intro: "Laissez vos coordonnées pour afficher la suite de votre résultat.",
        submitLabel: "Voir la suite",
        submittingLabel: "Envoi en cours…",
        consentHint: "Facultatif : sans cette case, la suite de votre résultat s'affiche tout de même.",
      };
    case "after_result_optional":
      return {
        heading: "Restons en contact",
        intro: "",
        submitLabel: "Envoyer",
        submittingLabel: "Envoi en cours…",
        consentHint: "Facultatif.",
      };
  }
}
