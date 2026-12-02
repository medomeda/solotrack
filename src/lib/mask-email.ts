/** « marie@exemple.fr » -> « m***@exemple.fr » : affichage partiel d'une adresse (page publique, confirmation de test). */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}
