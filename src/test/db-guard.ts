// Garde-fou : les tests ne doivent jamais pouvoir s'exécuter contre une base de développement ou de production.

/** Nom de base autorisé pour les tests : `blm_test` ou tout nom se terminant par `_test`. */
export function isAllowedTestDatabaseName(name: string): boolean {
  return name === "blm_test" || (name.length > "_test".length && name.endsWith("_test"));
}

/**
 * Valide l'URL de la base de test et la renvoie. Les messages d'erreur n'incluent jamais l'URL
 * (elle contient le mot de passe) ni le nom de la base.
 */
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) throw new Error("DATABASE_URL_TEST est absente : les tests d'intégration ne peuvent pas démarrer.");
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    throw new Error("DATABASE_URL_TEST n'est pas une URL valide : arrêt des tests.");
  }
  if (!isAllowedTestDatabaseName(databaseName)) {
    throw new Error("DATABASE_URL_TEST ne désigne pas une base de test (blm_test ou *_test) : arrêt des tests.");
  }
  return url;
}
