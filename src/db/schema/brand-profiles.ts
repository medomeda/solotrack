import { sql } from "drizzle-orm";
import { check, customType, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import {
  BRAND_COLORS,
  BRAND_DISPLAY_NAME_MAX_LENGTH,
  BRAND_LOGO_MAX_BYTES,
  BRAND_LOGO_MIME_TYPES,
} from "@/db/constants";

import { organization } from "./auth";

// Drizzle 0.45 n'a pas de colonne bytea native : le pilote `pg` renvoie un Buffer
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// Profil de marque du workspace (ADR 004) : habille les pages publiques des lead magnets.
// Une ligne au plus par workspace, créée au premier enregistrement ; absente = nom du workspace et teinte par défaut.
export const brandProfiles = pgTable(
  "brand_profiles",
  {
    // Relation 1-1 : la clé primaire est le workspace lui-même
    workspaceId: uuid("workspace_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    color: text("color").notNull().default("bleu"),
    // Lu uniquement par la route du logo (select explicite partout ailleurs : ne jamais charger l'image par défaut)
    logo: bytea("logo"),
    logoMimeType: text("logo_mime_type"),
    // Sert d'ETag / de paramètre anti-cache de l'URL du logo
    logoUpdatedAt: timestamp("logo_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      "brand_profiles_display_name_ck",
      sql`char_length(btrim(${t.displayName})) between 1 and ${sql.raw(String(BRAND_DISPLAY_NAME_MAX_LENGTH))} and char_length(${t.displayName}) <= ${sql.raw(String(BRAND_DISPLAY_NAME_MAX_LENGTH))}`,
    ),
    check("brand_profiles_color_ck", sql`${t.color} in (${inList(BRAND_COLORS)})`),
    check("brand_profiles_logo_mime_ck", sql`${t.logoMimeType} in (${inList(BRAND_LOGO_MIME_TYPES)})`),
    check("brand_profiles_logo_size_ck", sql`octet_length(${t.logo}) <= ${sql.raw(String(BRAND_LOGO_MAX_BYTES))}`),
    // Logo, type et date de mise à jour présents ensemble ou absents ensemble
    check(
      "brand_profiles_logo_consistency_ck",
      sql`(${t.logo} is null) = (${t.logoMimeType} is null) and (${t.logo} is null) = (${t.logoUpdatedAt} is null)`,
    ),
  ],
);
