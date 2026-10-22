type LogLevel = "info" | "warn" | "error";

/**
 * Journal structuré minimal : une ligne JSON par événement, sur stdout.
 * Ne jamais y passer d'e-mail, de nom, de mot de passe ni de jeton (security.md §3).
 */
export function log(level: LogLevel, event: string, fields: Record<string, string | number | boolean> = {}): void {
  process.stdout.write(`${JSON.stringify({ level, event, time: new Date().toISOString(), ...fields })}\n`);
}
