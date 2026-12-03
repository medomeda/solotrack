/**
 * Variable de personnalisation « prénom » (ADR 008 §13) : fonctions pures. Le prénom du contact, sinon la valeur de
 * remplacement de la Campagne, sinon vide, avec nettoyage de la ponctuation (« Bonjour , » devient « Bonjour, »).
 */
export const FIRST_NAME_TOKEN = "{{prenom}}";
export const FIRST_NAME_FALLBACK_MAX_LENGTH = 40;

/** Retire retours à la ligne et espaces multiples (un prénom ne doit jamais casser un en-tête ni une phrase). */
function squash(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function resolveFirstName(firstName: string | null | undefined, fallback: string | null | undefined): string {
  return squash(firstName ?? "") || squash(fallback ?? "");
}

/**
 * « Bonjour , » -> « Bonjour, » ; espaces doublés réduits ; espace retirée devant `,` et `.` seulement. L'espace devant
 * `; : ! ?` est conservée (typographie française : « ravie ! »).
 */
export function cleanPunctuation(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.])/g, "$1")
    .replace(/^[ \t]+|[ \t]+$/gm, "");
}

/** Objet : jeton `{{prenom}}` remplacé, ponctuation nettoyée, aucun retour à la ligne. */
export function resolveSubject(subject: string, firstName: string | null | undefined, fallback: string): string {
  const name = resolveFirstName(firstName, fallback);
  return squash(cleanPunctuation(subject.split(FIRST_NAME_TOKEN).join(name)));
}

/** Seul `{{prenom}}` est autorisé dans l'objet : retourne les autres jetons `{{…}}` trouvés (liste vide = valide). */
export function findForbiddenTokens(subject: string): string[] {
  const found = subject.match(/\{\{[^}]*\}\}/g) ?? [];
  return found.filter((token) => token !== FIRST_NAME_TOKEN);
}
