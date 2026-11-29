# Phase 2 — Lead Magnet Manager — Spécification technique (épic 2.1 Quiz)

**Statut :** proposée le 28/11/2026 par l'agent `architect`, à valider avec l'ADR 004 avant `/migrate-db`
**Documents liés :** `docs/phases/phase-2-prd.md` (règles et critères, qui font foi), `docs/adr/004-module-quiz.md`
(décisions et alternatives), `docs/TASKS.md` (backlog Phase 2), `docs/phases/phase-1-spec-technique.md` (conventions)
**Schéma Drizzle :** `src/db/schema/quizzes.ts`, `brand-profiles.ts`, `public-rate-limits.ts` ; constantes dans `src/db/constants.ts`

> Conventions de la Phase 1 inchangées : identifiants anglais, interface et URLs en français, `workspace_id` sur toute
> table métier, clés étrangères composites `(workspace_id, id)`, valeurs énumérées en `text` + CHECK généré depuis
> `src/db/constants.ts`, `select` explicite, `Result` de `src/lib/result.ts`, Server Actions via `runAction`.

## 1. Périmètre

Constructeur de quiz (5 étapes, enregistrement automatique), publication versionnée, page publique `/q/[slug]`
sans compte, écriture dans le CRM par le service d'upsert existant, Activité `quiz_completed`, statistiques, profil de
marque. Hors périmètre : `phase-2-prd.md` §2.6.

## 2. Schéma de données

| Table | Rôle | Colonnes clés | Contraintes et index |
|---|---|---|---|
| `quizzes` | Brouillon éditable | `title` (≤ 120, peut être vide en brouillon), `slug`, `status` (`draft`/`published`/`archived`), `content` jsonb, `has_unpublished_changes`, `source_id`, `first_published_at`, `archived_at`, `created_by` | `quizzes_slug_uq` **unique global** ; `quizzes_slug_ck` (format, 3-80) ; `quizzes_archived_ck` (statut archivé ⇔ date) ; FK composite `source_id` → `sources` **restrict** ; index (`workspace_id`, `status`, `updated_at` desc) |
| `quiz_versions` | Versions publiées, figées | `quiz_id`, `version_number`, `title`, `content` jsonb, `consent_version`, `published_by` | unique (`quiz_id`, `version_number`) (sert aussi « dernière version ») ; unique (`workspace_id`, `quiz_id`, `id`) cible des participations ; FK quiz **cascade** |
| `quiz_visits` | Visites anonymes, 1 par session | `quiz_id`, `session_id`, `utm_*` (5), `referrer_host` | unique (`quiz_id`, `session_id`) ; CHECK format de session et longueurs ≤ 100 ; index (`workspace_id`, `quiz_id`, `created_at`) ; FK quiz cascade |
| `quiz_submissions` | Participations | `quiz_id`, `version_id`, `session_id`, `status` (`started`/`completed`), `profile_id`, `heard_from`, `utm_*`, `referrer_host`, `started_at` (serveur), `completed_at` | unique partiel (`quiz_id`, `session_id`) **where status = 'started'** ; CHECK terminé ⇔ `completed_at` et profil ; FK (`workspace_id`, `quiz_id`, `version_id`) → `quiz_versions` (la version appartient au quiz) ; index démarrages et terminés (partiel) |
| `brand_profiles` | Profil de marque, 1-1 workspace | PK `workspace_id`, `display_name` (1-80), `color` (clé de palette), `logo` bytea, `logo_mime_type`, `logo_updated_at` | CHECK couleur ∈ 8 clés, type ∈ PNG/JPEG/WebP, taille ≤ 256 Kio, trio logo cohérent |
| `public_rate_limits` | Technique (pas métier) | PK `key`, `window_started_at`, `hits` | index `window_started_at` (purge) |

Aucune modification des tables existantes. `interactions_type_ck` contient déjà `quiz_completed` et `sources_type_ck`
déjà `quiz` : **pas de migration de CHECK** (l'ordre de `INTERACTION_TYPES` ne doit pas changer).

## 3. Contenu du quiz (`src/server/schemas/quiz-content.ts`)

Deux niveaux : **brouillon** permissif (champs vides admis, pour l'enregistrement automatique) et **publication**
(contrôles du §5). Lu avec `safeParse` : un contenu invalide en base est signalé, jamais exécuté.

```ts
const id = z.uuid();
export const quizAnswerSchema = z.strictObject({ id, text: z.string().trim().max(200), profileId: id.nullable() });
export const quizQuestionSchema = z.strictObject({
  id, text: z.string().trim().max(300), answers: z.array(quizAnswerSchema).max(8),
});
export const quizProfileSchema = z.strictObject({
  id, name: z.string().trim().max(60),
  priority: z.number().int().min(0).max(100).default(0),          // la plus haute l'emporte en cas d'égalité
  resultTitle: z.string().trim().max(160), resultText: z.string().trim().max(4000),
  tagId: id.nullable(),
  ctaLabel: z.string().trim().max(60), ctaUrl: z.string().trim().max(500), // http(s) vérifié à la publication
});
export const quizContentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  introduction: z.string().trim().max(2000),
  questions: z.array(quizQuestionSchema).max(30),
  profiles: z.array(quizProfileSchema).max(8),                     // ordre du tableau = ordre de définition
  capture: z.strictObject({
    text: z.string().trim().max(600),
    consentLabel: z.string().trim().max(400),                      // défaut neutre, sans promesse d'envoi (§2.8 point 4)
    heardFrom: z.strictObject({
      enabled: z.boolean(), options: z.array(z.string().trim().min(1).max(60)).max(10), allowOther: z.boolean(),
    }),
  }),
});
```

- **Ordre de définition** : les profils sont ajoutés en fin de tableau et **ne sont pas réordonnables** dans
  l'interface ; l'index du tableau est donc l'ordre de création. Supprimer un profil remet à `null` le `profileId`
  des réponses qui le visaient (bloquant à la publication).
- Taille d'un contenu : ≤ ~60 Ko par construction ; Server Action d'enregistrement bornée à 128 Ko.
- Texte affiché **comme texte** partout (pas de HTML, pas de Markdown) ; sauts de ligne via `white-space: pre-line`.

## 4. Moteur de calcul (`src/lib/quiz-engine.ts`, fonctions pures, partagées avec l'aperçu)

- `computeResult(content, answerIds: string[])` → `{ profileId, answers: [{ questionId, answerId }] }` ou
  `{ error: "MISSING" | "UNKNOWN" | "DUPLICATE" }` : chaque identifiant doit appartenir à une question du contenu,
  **exactement une** réponse par question, toutes les questions répondues, aucun doublon.
- `pickProfile(profiles, counts)` : chaque réponse compte 1 pour son profil ; maximum de réponses, puis **priorité la
  plus haute**, puis **plus petit index** (premier défini). Déterministe ; un profil jamais choisi a 0.
- `validateForPublish({ title, content, tagIds })` → `PublishIssue[]` (`{ step, code, message }`, §5).
- `toPublicContent(version)` : **retire** profils, `profileId` des réponses et `tagId` (le navigateur ne peut ni
  prévoir ni forger le résultat avant l'e-mail) ; `buildResultView(profile)` → `{ title, text, ctaLabel, ctaUrl }`.
- `buildAnswerSnapshot(content, answers)` → `[{ question, answer }]` (libellés tels qu'affichés, pour l'Activité).

## 5. Contrôles avant publication (bloquants, rattachés à une étape)

| Étape | Contrôle |
|---|---|
| `informations` | titre non vide après `trim` ; slug valide (déjà garanti par le CHECK) |
| `questions` | ≥ 1 question ; chaque question a un texte et ≥ 2 réponses ; aucune réponse vide ; chaque réponse a un `profileId` qui existe dans `profiles` |
| `resultats` | ≥ 1 profil ; chaque profil a un nom et un `resultText` ; chaque profil est **obtenable** (visé par ≥ 1 réponse) ; chaque profil a un `tagId` **existant dans le workspace** (relu en base) ; `ctaUrl`, s'il est renseigné, en `http://` ou `https://` (`new URL`, protocole vérifié) et `ctaLabel` renseigné avec lui |
| `capture` | `consentLabel` non vide ; si `heardFrom.enabled`, ≥ 1 choix |

## 6. Services, Server Actions et rôles

Services dans `src/server/services/quizzes.ts`, `quiz-stats.ts`, `brand-profile.ts`, `public-quiz.ts` ; actions dans
`src/server/actions/quizzes.ts` et `brand-profile.ts`. Toute requête filtre par `ctx.workspaceId`.

| Action | Droit (`permissions.ts`) | Effet |
|---|---|---|
| `listQuizzesAction`, `getQuizAction`, `getQuizStatsAction` | `read` (tous) | Liste (statut, dépublié, modifications non publiées, nombre de terminés), constructeur en lecture, statistiques |
| `createQuizAction` `{ title }` | `write` (editor, admin) | Brouillon, contenu par défaut, slug proposé (`slugify` + suffixe si pris) |
| `updateQuizDraftAction` `{ quizId, title?, slug?, content }` | `write` | Enregistrement automatique (dernier écrit gagne) ; `has_unpublished_changes = true` si une version existe ; slug refusé si une version existe ; archivé : `FORBIDDEN` |
| `checkSlugAction` `{ slug, quizId? }` | `write` | Disponibilité (unique global), réponse booléenne seulement |
| `duplicateQuizAction` | `write` | Nouveau brouillon : contenu copié avec **nouveaux UUID** (profils remappés), titre « (copie) », nouveau slug, sans version ni participation ni Origine |
| `publishQuizAction` | `write` | Transaction : contrôles §5 ; nouvelle version si aucune ou si titre/contenu diffèrent de la dernière ; `consent_version` +1 si le libellé change ; Origine créée à la 1re publication ; `status = published`, `has_unpublished_changes = false`, `first_published_at ??= now` |
| `unpublishQuizAction`, `archiveQuizAction`, `restoreQuizAction` | `delete` (admin) | `published → draft` ; `→ archived` ; `archived → draft` |
| `getQuizDeletionImpactAction`, `deleteQuizAction` | `delete` (admin) | Impact : participations terminées, démarrages et visites perdus ; suppression (cascade versions, visites, participations ; contacts, Étiquettes, Origine, Activités conservés) ; journal `quiz.deleted` |
| `getBrandProfileAction` / `updateBrandProfileAction` / `uploadBrandLogoAction` / `removeBrandLogoAction` | `read` / `configure` (admin) | Upsert de la ligne ; logo : `FormData`, ≤ 256 Kio, type vérifié par les octets magiques (PNG, JPEG, WebP) |

Création d'une Étiquette depuis l'étape Résultats : aujourd'hui réservée à l'admin (`createTagAction`, `configure`).
**Point à arbitrer** (§10).

Logo servi par `GET /api/brand/logo` (session, aperçu du dashboard) et `GET /api/public/q/[slug]/logo` (quiz publié
seulement) : `Content-Type` relu en base, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=86400`,
URL suffixée par `?v=<logo_updated_at>`.

## 7. Page et route publiques

**Lecture** : `src/app/q/[slug]/page.tsx` (hors groupe `(dashboard)`) appelle `getPublicQuiz(slug)` : quiz
`published` + dernière version + profil de marque, en une lecture, avec `select` explicite. Renvoie seulement
`{ versionId, title, introduction, questions (sans profileId), capture, brand: { displayName, color, logoUrl } }`.
Slug inconnu, brouillon, dépublié, archivé : **même** page « Ce quiz n'est pas disponible » (statut 404), aucune donnée.

**Écriture** : `POST /api/public/q/[slug]` (`src/app/api/public/q/[slug]/route.ts`), autres méthodes 405.
Ordre des contrôles : méthode → `Content-Type: application/json` (415) → `Origin` égal à l'origine de l'application
(403) → limite globale par IP (429) → taille ≤ 16 Ko (`Content-Length` puis longueur lue, 413) → JSON + Zod **strict**
(400) → quiz publié (404) → limite par IP et par quiz (429, **aucune écriture**) → service.

```ts
const sessionId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
const traffic = { utm: z.strictObject({ source, medium, campaign, term, content }).partial().optional(), // ≤ 100 chacun
                  referrer: z.string().max(500).optional() };   // le serveur n'en garde que l'hôte
z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("visit"), sessionId, ...traffic }),
  z.strictObject({ type: z.literal("start"), sessionId, renderedVersionId: z.uuid(), ...traffic }),
  z.strictObject({ type: z.literal("complete"), sessionId, answerIds: z.array(z.uuid()).min(1).max(30),
    email: emailSchema, firstName: z.string().trim().max(100).optional(), consent: z.boolean(),
    heardFrom: z.string().trim().max(100).optional(), website: z.literal("").optional() }), // champ piège
]);
```

| Événement | Effet | Réponse |
|---|---|---|
| `visit` (ouverture de la page) | `quiz_visits` `ON CONFLICT DO NOTHING` | 204 |
| `start` (premier choix de réponse, et à chaque rechargement) | participation `started` sur la dernière version, idempotente par session (index partiel) | 200 `{ versionId }` ; si la participation est sur une autre version que `renderedVersionId`, `content` public de **sa** version est joint (reprise sans perturbation) |
| `complete` | voir ci-dessous | 200 `{ result: { title, text, ctaLabel, ctaUrl } }` |

**Soumission (`completeQuizSubmission`)**, une seule `db.transaction` :
1. Participation `started` de (quiz, session) lue `FOR UPDATE` ; absente → 409 générique (le client renvoie `start`).
2. Anti-robot : champ piège non vide → 400 sans écriture ; délai `now - started_at` < max(3 s, 1 s × nb questions) → 400.
3. Contenu de **sa** version relu et validé ; `computeResult` (identifiants seulement, aucun score accepté) ; erreur → 400.
4. `upsertContactInTx(tx, { workspaceId: quiz.workspaceId, userId: null }, { email, firstName, sourceId: quiz.sourceId,
   consentAt: consent ? now : undefined, consentSource: consent ? "Quiz : <titre>" : null }, "quiz")` : nouveau →
   Prospect, première Étape (`NO_STAGE` → 500 générique, journalisé), `contact_created { origin: "quiz", quizId }` ;
   existant → seuls les champs vides complétés, rien d'écrasé, Origine conservée.
5. Étiquette du profil relue dans le workspace ; `contact_tags ON CONFLICT DO NOTHING RETURNING` ; si créée : `tag_added`.
6. `quiz_completed` (metadata §8) ; 7. participation → `completed`, `profile_id`, `heard_from`, `completed_at`.

Erreur : `{ success: false, error: "Une erreur est survenue, réessayez", code }`, jamais de détail ; journal sans
e-mail ni IP (`quizId`, `workspaceId`, nom d'erreur). Le contexte système n'est construit que par
`resolvePublishedQuiz(slug)` (`server-only`) ; `ContactWriteContext = { workspaceId; userId: string | null }` (ADR 004 §7).

**Limitation de débit** (`src/server/services/rate-limit.ts`, table `public_rate_limits`, fenêtre fixe de 10 min) :
`public:<ipHash>` 300, tous slugs confondus (freine l'énumération d'adresses) ; `quiz-event:<quizId>:<ipHash>` 60 (visit + start) ; `quiz-complete:<quizId>:<ipHash>` 30 (5 à l'origine, relevé le 2026-11-29 : atelier sur un même Wi-Fi, IP partagées des opérateurs mobiles) ; `ipHash` = HMAC-SHA256 de
l'IP avec `PUBLIC_HASH_SECRET` (nouvelle variable, `.env.example`). IP : premier élément de `x-forwarded-for` si
`TRUST_PROXY=1` (Vercel), sinon `local`. Purge `window_started_at < now() - interval '1 day'` à environ 1 % des appels.

**Proxy** (`src/lib/auth-redirect.ts`) : pages publiques par **préfixe** `/q/` (avec ou sans cookie, jamais redirigées)
et routes API par préfixe `/api/public/` (jamais 401). Tests à ajouter dans `auth-redirect.test.ts` : `/q/talent-impact`
et `/api/public/q/talent-impact` passent sans cookie ; `/q/x` n'est pas redirigé avec cookie ; `/qx`, `/quiz`,
`/api/publicx`, `/api/public-q` restent protégés ; `/api/contacts` reste 401 sans cookie.

**En-têtes** : la page publique garde les en-têtes de sécurité globaux ; `img-src 'self'` suffit (logo servi par nous) ;
lien d'appel à l'action en `target="_blank" rel="noopener noreferrer"`.

## 8. Statistiques et fil d'activité

Requêtes (`quiz-stats.ts`), toutes `where workspace_id = ctx.workspaceId and quiz_id = :id` et période (défaut : depuis
`first_published_at`, heure de Paris) :
- Visites : `count(*)` sur `quiz_visits` (`created_at`) ; démarrages : `count(*)` sur `quiz_submissions` (`started_at`) ;
  terminés : `count(*) filter (where status = 'completed')` (`completed_at`) ; taux = terminés / démarrages (0 si aucun).
- Par profil : `group by profile_id` des terminés ; nom pris dans la plus récente version qui contient ce profil.
- Origine du trafic : `group by coalesce(utm_source, referrer_host, 'Lien direct')`, sur visites et terminés.

Activité `quiz_completed`, `content` nul, `metadata` :
`{ quizId, quizTitle, versionId, versionNumber, submissionId, profileId, profileName, answers: [{ question, answer }],
heardFrom, utm: { source, medium, campaign, term, content } | null, referrerHost, consent: { given, at, textVersion, text } }`.
Rendu (`activity-helpers.ts`) : « Quiz complété : <quizTitle> — profil <profileName> », dépliable (questions et réponses,
« connu par », UTM) ; `contact_created` avec `origin: "quiz"` → libellé « Quiz ». Lecture défensive (metadata absent ou
partiel = libellé seul), comme `tag_added`.

## 9. Plan de migration (via `/migrate-db`, une transaction, migration `0002_module_quiz`)

**Opérations, dans l'ordre** (SQL généré par `drizzle-kit generate`, à relire contre cette liste) :
1. `CREATE TABLE brand_profiles` (PK `workspace_id`, 5 CHECK) + FK `organization` cascade
2. `CREATE TABLE quizzes` (unique `(workspace_id, id)`, 5 CHECK) + FK `organization` cascade, `user` set null,
   `quizzes_source_fk` composite restrict ; `CREATE UNIQUE INDEX quizzes_slug_uq` ; index de liste
3. `CREATE TABLE quiz_versions` (3 uniques, 3 CHECK) + FK `organization`, `user` set null, `quiz_versions_quiz_fk` cascade
4. `CREATE TABLE quiz_visits` (2 CHECK) + FK ; `quiz_visits_quiz_session_uq` ; index période
5. `CREATE TABLE quiz_submissions` (unique, 4 CHECK) + FK `quiz_submissions_quiz_fk`, `quiz_submissions_version_fk`
   (3 colonnes, après la création de `quiz_versions`) ; index partiel unique `quiz_submissions_open_session_uq` ; 2 index
6. `CREATE TABLE public_rate_limits` + index
Aucun `ALTER` sur une table existante. À vérifier dans le SQL généré : **aucune** instruction sur `interactions_type_ck`.

**Risques** : faibles. Tables neuves et vides : pas de réécriture, verrous brefs sur `organization`, `user`, `sources`
(ajout de FK : `SHARE ROW EXCLUSIVE` sur la table référencée, quelques millisecondes). Aucune donnée existante modifiée.
RLS non encore en place (ADR 001) : à prévoir sur les cinq tables métier, avec le contexte système de la route publique.

**Retour arrière** (`drizzle/rollbacks/module_quiz.sql`, ordre inverse) : exporter avant si des données existent
(`quiz_*`, `brand_profiles`) ; `DROP TABLE public_rate_limits, quiz_submissions, quiz_visits, quiz_versions, quizzes,
brand_profiles` (dans cet ordre). Effet : perte des quiz, versions, statistiques et du profil de marque ; les contacts,
Étiquettes, Origines « Quiz : … » et Activités `quiz_completed` **restent** (aucune FK vers ces tables). Retirer ensuite
l'entrée `0002` de `drizzle/meta/_journal.json` et son snapshot.

**Vérifications après migration** :
- `\d quizzes`, `\d quiz_versions`, `\d quiz_visits`, `\d quiz_submissions`, `\d brand_profiles`, `\d public_rate_limits` :
  contraintes et index du §2 présents
- `pg_get_constraintdef` de `interactions_type_ck` inchangé ; `select count(*) from contacts` et `from interactions` identiques
- En transaction annulée : slug en double (deux workspaces) refusé ; slug `Talent_Impact` refusé ; deux participations
  `started` même (quiz, session) refusées, une `started` + une `completed` acceptées ; version d'un autre quiz refusée par
  `quiz_submissions_version_fk` ; couleur `rouge` et logo SVG refusés ; supprimer un quiz supprime versions, visites,
  participations et laisse l'Origine
- `npx tsc --noEmit`, `npm run test`, `npm run test:e2e`

## 10. Points à arbitrer par l'utilisateur

1. **Étiquette créée sur place par un éditeur** (PRD parcours B.3) alors que créer une Étiquette est réservé à l'admin
   (`configure`). Proposition : l'éditeur peut **créer** (jamais renommer ni supprimer) une Étiquette depuis le constructeur
   (`createTagFromQuizAction`, droit `write`) ; sinon l'éditeur ne peut que choisir une Étiquette existante.
2. **Slug figé après la première publication** (ADR 004 §3).
3. **Limitation de débit en base** plutôt qu'en mémoire (ADR 004 §8) et nouvelle variable `PUBLIC_HASH_SECRET`.
4. **Logo en base** (`bytea`, 256 Kio, sans SVG) plutôt qu'une URL (ADR 004 §5).
5. **Pas de `contact_id` sur la participation** (ADR 004 §4) : le lien vit dans l'Activité.
6. Enregistrement automatique « dernier écrit gagne » (équipe de 2-3 personnes) ; verrou optimiste plus tard si besoin.
