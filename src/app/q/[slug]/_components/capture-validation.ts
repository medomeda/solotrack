/**
 * Validation de l'écran de capture côté navigateur (retour immédiat) ; le serveur revalide tout (schéma strict).
 * Même schéma d'e-mail que le CRM (`emailSchema`), donc même normalisation.
 */
import type { PublicQuizContent } from "@/lib/quiz-engine";
import { emailSchema } from "@/server/schemas/contacts";

/** Valeur interne du choix « Autre » (jamais envoyée telle quelle : on envoie le texte précisé). */
export const OTHER_CHOICE = "__autre__";

export type CaptureValues = {
  firstName: string;
  email: string;
  consent: boolean;
  heardFromChoice: string;
  heardFromOther: string;
};

export type CaptureData = { email: string; firstName?: string; consent: boolean; heardFrom?: string };

export type CaptureOutcome =
  | { ok: true; data: CaptureData }
  | { ok: false; errors: Partial<Record<keyof CaptureValues, string>> };

const MAX_SHORT_TEXT = 100;

export function validateCapture(
  values: CaptureValues,
  heardFrom: PublicQuizContent["capture"]["heardFrom"],
): CaptureOutcome {
  const errors: Partial<Record<keyof CaptureValues, string>> = {};

  const email = emailSchema.safeParse(values.email);
  if (values.email.trim() === "") errors.email = "Indiquez votre adresse e-mail pour découvrir votre profil.";
  else if (!email.success) errors.email = "Cette adresse e-mail n'est pas valide (exemple : prenom@domaine.fr).";

  const firstName = values.firstName.trim();
  if (firstName.length > MAX_SHORT_TEXT) errors.firstName = "Votre prénom est trop long (100 caractères au plus).";

  let heardFromValue: string | undefined;
  if (heardFrom.enabled && values.heardFromChoice) {
    if (values.heardFromChoice === OTHER_CHOICE) {
      const other = values.heardFromOther.trim();
      if (!heardFrom.allowOther) heardFromValue = undefined;
      else if (other.length > MAX_SHORT_TEXT)
        errors.heardFromOther = "Votre précision est trop longue (100 caractères au plus).";
      else heardFromValue = other || undefined;
    } else if (heardFrom.options.includes(values.heardFromChoice)) {
      heardFromValue = values.heardFromChoice;
    }
  }

  if (Object.keys(errors).length > 0 || !email.success) return { ok: false, errors };
  return {
    ok: true,
    data: {
      email: email.data,
      ...(firstName ? { firstName } : {}),
      consent: values.consent,
      ...(heardFromValue ? { heardFrom: heardFromValue } : {}),
    },
  };
}
