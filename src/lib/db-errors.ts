/** Codes d'erreur PostgreSQL utiles aux services métier. */
const PG_UNIQUE_VIOLATION = "23505";
const PG_FOREIGN_KEY_VIOLATION = "23503";
const PG_SERIALIZATION_FAILURE = "40001";

/** Remonte la chaîne des `cause` (Drizzle enveloppe l'erreur du pilote `pg`). */
function hasSqlState(error: unknown, state: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && typeof current === "object" && current !== null; depth++) {
    if ("code" in current && current.code === state) return true;
    current = "cause" in current ? current.cause : null;
  }
  return false;
}

/** Violation d'unicité (23505) : e-mail de contact ou nom d'étape déjà pris dans le workspace. */
export function isUniqueViolation(error: unknown): boolean {
  return hasSqlState(error, PG_UNIQUE_VIOLATION);
}

/** Violation de clé étrangère (23503) : par exemple suppression d'une étape encore référencée. */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasSqlState(error, PG_FOREIGN_KEY_VIOLATION);
}

/** Échec de sérialisation (40001) : une transaction `repeatable read` a rencontré une modification concurrente. */
export function isSerializationFailure(error: unknown): boolean {
  return hasSqlState(error, PG_SERIALIZATION_FAILURE);
}
