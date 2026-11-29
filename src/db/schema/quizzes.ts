import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import {
  PUBLIC_SESSION_ID_REGEX,
  QUIZ_SLUG_MAX_LENGTH,
  QUIZ_SLUG_MIN_LENGTH,
  QUIZ_SLUG_REGEX,
  QUIZ_STATUSES,
  QUIZ_SUBMISSION_STATUSES,
  QUIZ_TITLE_MAX_LENGTH,
  TRAFFIC_FIELD_MAX_LENGTH,
} from "@/db/constants";

import { organization, user } from "./auth";
import { sources } from "./sources";

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));
const raw = (value: string | number) => sql.raw(typeof value === "number" ? String(value) : `'${value}'`);
const trafficMax = raw(TRAFFIC_FIELD_MAX_LENGTH);
// Borne de `quiz_submissions.answer_ids` : égale à QUIZ_MAX_QUESTIONS (`src/server/schemas/quiz-content.ts`)
const SUBMISSION_ANSWER_IDS_MAX = 30;

/* -------------------------------------------------------------------------- */
/* Quiz (brouillon)                                                           */
/* -------------------------------------------------------------------------- */

// Quiz : brouillon éditable. Le contenu (introduction, questions, réponses, profils, capture) est un jsonb
// validé par `quizContentSchema` (Zod) à l'écriture ET à la lecture (ADR 004).
export const quizzes = pgTable(
  "quizzes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    // Titre du brouillon (peut être vide pendant l'édition ; exigé à la publication)
    title: text("title").notNull(),
    // Adresse publique /q/[slug] : unique sur TOUTE la plateforme (l'URL ne porte pas le workspace).
    // Modifiable tant que le quiz n'a jamais été publié, figée ensuite (ADR 004 §5).
    slug: text("slug").notNull(),
    status: text("status").notNull().default("draft"),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    // Vrai quand le brouillon diffère de la dernière version publiée
    hasUnpublishedChanges: boolean("has_unpublished_changes").notNull().default(false),
    // Origine des nouveaux contacts, créée à la première publication (« Quiz : <titre> »)
    sourceId: uuid("source_id"),
    firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    // Cible des clés étrangères composites
    unique("quizzes_workspace_id_uq").on(t.workspaceId, t.id),
    uniqueIndex("quizzes_slug_uq").on(t.slug),
    check(
      "quizzes_slug_ck",
      sql`${t.slug} ~ ${raw(QUIZ_SLUG_REGEX)} and char_length(${t.slug}) between ${raw(QUIZ_SLUG_MIN_LENGTH)} and ${raw(QUIZ_SLUG_MAX_LENGTH)}`,
    ),
    check("quizzes_title_ck", sql`char_length(${t.title}) <= ${raw(QUIZ_TITLE_MAX_LENGTH)}`),
    check("quizzes_status_ck", sql`${t.status} in (${inList(QUIZ_STATUSES)})`),
    check("quizzes_content_object_ck", sql`jsonb_typeof(${t.content}) = 'object'`),
    check("quizzes_archived_ck", sql`(${t.status} = 'archived') = (${t.archivedAt} is not null)`),
    // MATCH SIMPLE : non évaluée tant que source_id est null. Restrict : l'Origine survit au quiz (contacts rattachés)
    foreignKey({
      name: "quizzes_source_fk",
      columns: [t.workspaceId, t.sourceId],
      foreignColumns: [sources.workspaceId, sources.id],
    }).onDelete("restrict"),
    // Liste des quiz d'un workspace, filtrée par statut
    index("quizzes_workspace_status_updated_at_idx").on(t.workspaceId, t.status, t.updatedAt.desc()),
  ],
);

/* -------------------------------------------------------------------------- */
/* Versions publiées (figées)                                                 */
/* -------------------------------------------------------------------------- */

// Une ligne par publication qui change quelque chose. Jamais modifiée ni supprimée seule (cascade du quiz).
// La version servie par le lien public est la plus récente (version_number max) d'un quiz au statut `published`.
export const quizVersions = pgTable(
  "quiz_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    quizId: uuid("quiz_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    title: text("title").notNull(),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    // Version du texte de consentement : +1 à chaque publication dont le libellé diffère de la version précédente
    consentVersion: integer("consent_version").notNull(),
    publishedBy: uuid("published_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    unique("quiz_versions_workspace_id_uq").on(t.workspaceId, t.id),
    // Cible de la clé composite des participations : garantit que la version appartient bien au quiz
    unique("quiz_versions_workspace_quiz_id_uq").on(t.workspaceId, t.quizId, t.id),
    // Sert aussi la lecture de la dernière version (order by version_number desc limit 1)
    unique("quiz_versions_quiz_number_uq").on(t.quizId, t.versionNumber),
    check("quiz_versions_number_ck", sql`${t.versionNumber} >= 1`),
    check("quiz_versions_consent_version_ck", sql`${t.consentVersion} >= 1`),
    check("quiz_versions_content_object_ck", sql`jsonb_typeof(${t.content}) = 'object'`),
    foreignKey({
      name: "quiz_versions_quiz_fk",
      columns: [t.workspaceId, t.quizId],
      foreignColumns: [quizzes.workspaceId, quizzes.id],
    }).onDelete("cascade"),
  ],
);

/* -------------------------------------------------------------------------- */
/* Visites (anonymes, une par session)                                        */
/* -------------------------------------------------------------------------- */

// Aucune donnée personnelle : ni e-mail, ni nom, ni IP, ni identifiant persistant (session aléatoire par onglet).
export const quizVisits = pgTable(
  "quiz_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    quizId: uuid("quiz_id").notNull(),
    sessionId: text("session_id").notNull(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    // Hôte du référent seulement (jamais l'URL complète, qui peut contenir des données personnelles)
    referrerHost: text("referrer_host"),
  },
  (t) => [
    // Une visite par session : insertion ON CONFLICT DO NOTHING
    uniqueIndex("quiz_visits_quiz_session_uq").on(t.quizId, t.sessionId),
    check("quiz_visits_session_id_ck", sql`${t.sessionId} ~ ${raw(PUBLIC_SESSION_ID_REGEX)}`),
    check(
      "quiz_visits_traffic_length_ck",
      sql`coalesce(char_length(${t.utmSource}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmMedium}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmCampaign}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmTerm}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmContent}), 0) <= ${trafficMax} and coalesce(char_length(${t.referrerHost}), 0) <= ${trafficMax}`,
    ),
    foreignKey({
      name: "quiz_visits_quiz_fk",
      columns: [t.workspaceId, t.quizId],
      foreignColumns: [quizzes.workspaceId, quizzes.id],
    }).onDelete("cascade"),
    // Statistiques sur une période
    index("quiz_visits_workspace_quiz_created_at_idx").on(t.workspaceId, t.quizId, t.createdAt),
  ],
);

/* -------------------------------------------------------------------------- */
/* Participations                                                             */
/* -------------------------------------------------------------------------- */

// Une participation = un passage. Liée à la version publiée au moment où elle a commencé.
// Pas de contact_id : le lien participation -> contact vit dans l'Activité `quiz_completed` (metadata.submissionId),
// supprimée avec le contact ; la participation reste une donnée statistique anonyme (ADR 004 §4).
export const quizSubmissions = pgTable(
  "quiz_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    quizId: uuid("quiz_id").notNull(),
    versionId: uuid("version_id").notNull(),
    sessionId: text("session_id").notNull(),
    status: text("status").notNull().default("started"),
    // Identifiant du profil obtenu dans le contenu de la version (recalculé par le serveur)
    profileId: uuid("profile_id"),
    // Réponse à « Comment nous avez-vous connu ? » (choix ou texte « Autre », borné)
    heardFrom: text("heard_from"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    referrerHost: text("referrer_host"),
    // Horodatage serveur : sert aussi au délai minimal anti-robot
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // ADR 005 (révisé le 2026-11-29) : identifiants des réponses choisies, dans l'ordre des questions de SA version,
    // figés à la fin du quiz. Servent à construire l'Activité au moment de la capture (capture après le résultat),
    // sans que le navigateur renvoie ses réponses. Aucune donnée personnelle. Nul pour les participations antérieures.
    answerIds: uuid("answer_ids").array(),
    // ADR 005 : instant où le contact a été capturé (e-mail reçu, contact créé ou retrouvé). Capture avant le résultat :
    // égal à completed_at ; après le résultat : plus tard, ou jamais (répondante qui ne laisse rien). Une seule capture
    // par participation (mise à jour conditionnée à captured_at nul). Sert l'indicateur « Contacts capturés ».
    capturedAt: timestamp("captured_at", { withTimezone: true }),
  },
  (t) => [
    unique("quiz_submissions_workspace_id_uq").on(t.workspaceId, t.id),
    check("quiz_submissions_status_ck", sql`${t.status} in (${inList(QUIZ_SUBMISSION_STATUSES)})`),
    check(
      "quiz_submissions_completed_ck",
      sql`(${t.status} = 'completed') = (${t.completedAt} is not null) and (${t.status} = 'started' or ${t.profileId} is not null)`,
    ),
    check("quiz_submissions_session_id_ck", sql`${t.sessionId} ~ ${raw(PUBLIC_SESSION_ID_REGEX)}`),
    check(
      "quiz_submissions_traffic_length_ck",
      sql`coalesce(char_length(${t.utmSource}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmMedium}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmCampaign}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmTerm}), 0) <= ${trafficMax} and coalesce(char_length(${t.utmContent}), 0) <= ${trafficMax} and coalesce(char_length(${t.referrerHost}), 0) <= ${trafficMax} and coalesce(char_length(${t.heardFrom}), 0) <= ${trafficMax}`,
    ),
    foreignKey({
      name: "quiz_submissions_quiz_fk",
      columns: [t.workspaceId, t.quizId],
      foreignColumns: [quizzes.workspaceId, quizzes.id],
    }).onDelete("cascade"),
    // La version doit appartenir au même quiz et au même workspace
    foreignKey({
      name: "quiz_submissions_version_fk",
      columns: [t.workspaceId, t.quizId, t.versionId],
      foreignColumns: [quizVersions.workspaceId, quizVersions.quizId, quizVersions.id],
    }).onDelete("cascade"),
    // Une seule participation en cours par session et par quiz (le démarrage est idempotent)
    uniqueIndex("quiz_submissions_open_session_uq").on(t.quizId, t.sessionId).where(sql`${t.status} = 'started'`),
    // Statistiques : démarrages et terminés sur une période, répartition par profil
    index("quiz_submissions_workspace_quiz_started_at_idx").on(t.workspaceId, t.quizId, t.startedAt),
    index("quiz_submissions_workspace_quiz_completed_at_idx")
      .on(t.workspaceId, t.quizId, t.completedAt)
      .where(sql`${t.status} = 'completed'`),
    // ADR 005 : une capture suppose une participation terminée, et ne la précède jamais
    check(
      "quiz_submissions_captured_ck",
      sql`${t.capturedAt} is null or (${t.status} = 'completed' and ${t.capturedAt} >= ${t.completedAt})`,
    ),
    // ADR 005 : réponses figées seulement à la fin, une par question (30 questions au plus)
    check(
      "quiz_submissions_answer_ids_ck",
      sql`${t.answerIds} is null or (${t.status} = 'completed' and cardinality(${t.answerIds}) between 1 and ${raw(SUBMISSION_ANSWER_IDS_MAX)})`,
    ),
    // Statistiques : contacts capturés sur une période
    index("quiz_submissions_workspace_quiz_captured_at_idx")
      .on(t.workspaceId, t.quizId, t.capturedAt)
      .where(sql`${t.capturedAt} is not null`),
  ],
);
