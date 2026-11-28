import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Limitation de débit des routes publiques (page publique du quiz), partagée entre instances serverless (ADR 004 §8).
// Table TECHNIQUE, pas métier (comme `rate_limit` de BetterAuth) : pas de workspace_id. Aucune IP en clair :
// la clé contient une empreinte HMAC de l'IP, et les fenêtres expirées sont purgées.
// Exemple de clé : "quiz-complete:<quizId>:<hmac(ip)>".
export const publicRateLimits = pgTable(
  "public_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
    hits: integer("hits").notNull().default(1),
  },
  (t) => [
    check("public_rate_limits_hits_ck", sql`${t.hits} >= 1`),
    check("public_rate_limits_key_ck", sql`char_length(${t.key}) <= 200`),
    // Purge des fenêtres expirées
    index("public_rate_limits_window_idx").on(t.windowStartedAt),
  ],
);
