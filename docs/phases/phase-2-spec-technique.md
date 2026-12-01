# Phase 2 — Lead Magnet Manager — Spécification technique (épic 2.1 Quiz)

**Statut :** proposée le 28/11/2026 par l'agent `architect`, validée avec l'ADR 004 (migration `0002` appliquée).
**Révisée le 2026-11-29** (refonte profils, points et capture, ADR 005 **proposée**) : §1, §2, §3, §4, §5, §6, §7, §8,
§9 bis et §10 ; chaque passage révisé porte la mention « révisé le 2026-11-29 ».
**Révisée le 2026-11-30** (second mode de calcul « par plage de score », ADR 006 **proposée**, **aucune migration**) :
§2 (note), §3, §4, §5, §6, §7, §8 et §10 ; chaque passage porte la mention « révisé le 2026-11-30 ».
**Révisée le 2026-11-30** (épic 2.5 Attribution, ADR 007 **proposée**, **une migration `0004_attribution_canaux`**, non générée) :
§9 ter, §10 (points 13 à 15) et §11 ; chaque passage porte la mention « révisé le 2026-11-30 ».
**Documents liés :** `docs/phases/phase-2-prd.md` (règles et critères, qui font foi), `docs/adr/004-module-quiz.md`,
`docs/adr/005-quiz-profils-et-capture.md`, `docs/adr/006-quiz-mode-plages-de-score.md` et `docs/adr/007-attribution-canaux.md` (décisions et alternatives), `docs/TASKS.md` (backlog Phase 2), `docs/phases/phase-1-spec-technique.md` (conventions)
**Schéma Drizzle :** `src/db/schema/quizzes.ts`, `brand-profiles.ts`, `public-rate-limits.ts` ; constantes dans `src/db/constants.ts`

> Conventions de la Phase 1 inchangées : identifiants anglais, interface et URLs en français, `workspace_id` sur toute
> table métier, clés étrangères composites `(workspace_id, id)`, valeurs énumérées en `text` + CHECK généré depuis
> `src/db/constants.ts`, `select` explicite, `Result` de `src/lib/result.ts`, Server Actions via `runAction`.

## 1. Périmètre

Constructeur de quiz (6 étapes depuis la révision du 2026-11-29 : Informations, Profils, Questions, Résultats,
Capture, Publication ; enregistrement automatique ; aperçu ordinateur et aperçu mobile dans un cadre de téléphone),
publication versionnée, page publique `/q/[slug]`
sans compte, écriture dans le CRM par le service d'upsert existant, Activité `quiz_completed`, statistiques, profil de
marque. Hors périmètre : `phase-2-prd.md` §2.6.

## 2. Schéma de données

| Table | Rôle | Colonnes clés | Contraintes et index |
|---|---|---|---|
| `quizzes` | Brouillon éditable | `title` (≤ 120, peut être vide en brouillon), `slug`, `status` (`draft`/`published`/`archived`), `content` jsonb, `has_unpublished_changes`, `source_id`, `first_published_at`, `archived_at`, `created_by` | `quizzes_slug_uq` **unique global** ; `quizzes_slug_ck` (format, 3-80) ; `quizzes_archived_ck` (statut archivé ⇔ date) ; FK composite `source_id` → `sources` **restrict** ; index (`workspace_id`, `status`, `updated_at` desc) |
| `quiz_versions` | Versions publiées, figées | `quiz_id`, `version_number`, `title`, `content` jsonb, `consent_version`, `published_by` | unique (`quiz_id`, `version_number`) (sert aussi « dernière version ») ; unique (`workspace_id`, `quiz_id`, `id`) cible des participations ; FK quiz **cascade** |
| `quiz_visits` | Visites anonymes, 1 par session | `quiz_id`, `session_id`, `utm_*` (5), `referrer_host` | unique (`quiz_id`, `session_id`) ; CHECK format de session et longueurs ≤ 100 ; index (`workspace_id`, `quiz_id`, `created_at`) ; FK quiz cascade |
| `quiz_submissions` | Participations | `quiz_id`, `version_id`, `session_id`, `status` (`started`/`completed`), `profile_id`, `heard_from`, `utm_*`, `referrer_host`, `started_at` (serveur), `completed_at` ; **révisé le 2026-11-29 (ADR 005)** : `answer_ids` (uuid[], réponses figées à la fin), `captured_at` (capture du contact) | unique partiel (`quiz_id`, `session_id`) **where status = 'started'** ; CHECK terminé ⇔ `completed_at` et profil ; FK (`workspace_id`, `quiz_id`, `version_id`) → `quiz_versions` (la version appartient au quiz) ; index démarrages et terminés (partiel) ; **2026-11-29** : `quiz_submissions_captured_ck` (capturée ⇒ terminée et `captured_at >= completed_at`), `quiz_submissions_answer_ids_ck` (renseigné ⇒ terminée, 1 à 30 éléments), index partiel `quiz_submissions_workspace_quiz_captured_at_idx` |
| `brand_profiles` | Profil de marque, 1-1 workspace | PK `workspace_id`, `display_name` (1-80), `color` (clé de palette), `logo` bytea, `logo_mime_type`, `logo_updated_at` | CHECK couleur ∈ 8 clés, type ∈ PNG/JPEG/WebP, taille ≤ 256 Kio, trio logo cohérent |
| `public_rate_limits` | Technique (pas métier) | PK `key`, `window_started_at`, `hits` | index `window_started_at` (purge) |

Migration `0002` : aucune modification des tables existantes. Migration `0003_quiz_capture` (révisé le 2026-11-29) :
deux colonnes nullables, deux CHECK et un index sur `quiz_submissions`, rien d'autre (§9 bis). **Révisé le 2026-11-30 (ADR 006) : aucune migration** pour le mode plages (tout vit dans le jsonb `content`, sans CHECK sur
son contenu ; aucun fichier de `src/db/` modifié). `interactions_type_ck` contient déjà `quiz_completed` et `sources_type_ck`
déjà `quiz` : **pas de migration de CHECK** (l'ordre de `INTERACTION_TYPES` ne doit pas changer).

## 3. Contenu du quiz (`src/server/schemas/quiz-content.ts`) — révisé le 2026-11-29 (ADR 005)

Deux niveaux : **brouillon** permissif (champs vides admis, pour l'enregistrement automatique) et **publication**
(contrôles du §5). Lu avec `safeParse` : un contenu invalide en base est signalé, jamais exécuté.
**Écriture : v2 seulement. Lecture : v1 ou v2**, la v1 étant convertie (ci-dessous). Le schéma v1 du 28/11/2026
(`profileId` par réponse, capture sans mode) est déplacé tel quel, figé, dans `src/server/schemas/quiz-content-v1.ts`.

```ts
const id = z.uuid();
const text = (max: number) => z.string().trim().max(max).refine((v) => !v.includes("\0")); // inchangé
export const QUIZ_MAX_POINTS = 10;          // points entiers 0..10 par profil et par réponse
export const QUIZ_MAX_RESULT_ITEMS = 5;     // forces, axes de progrès, recommandations
export const QUIZ_MAX_EXTRA_FIELDS = 5;
export const QUIZ_MAX_CHOICE_OPTIONS = 10;
const uniqueBy = <T>(key: (item: T) => string) => (items: T[]) => new Set(items.map(key)).size === items.length;

export const quizProfilePointsSchema = z
  .array(z.strictObject({ profileId: id, points: z.number().int().min(0).max(QUIZ_MAX_POINTS) }))
  .max(QUIZ_MAX_PROFILES)
  .refine(uniqueBy((p) => p.profileId), "Profil en double");          // un seul élément par profil
export const quizAnswerSchema = z.strictObject({ id, text: text(200), profilePoints: quizProfilePointsSchema });
export const quizQuestionSchema = z.strictObject({
  id, text: text(300), answers: z.array(quizAnswerSchema).max(QUIZ_MAX_ANSWERS),
});

const resultItems = z.array(text(200)).max(QUIZ_MAX_RESULT_ITEMS);
export const quizProfileSchema = z.strictObject({
  id, name: text(60),
  priority: z.number().int().min(0).max(100).default(0),               // la plus haute l'emporte en cas d'égalité
  tagId: id.nullable(),
  resultTitle: text(160), resultText: text(4000),
  strengths: resultItems, improvements: resultItems, recommendations: resultItems, // facultatifs, masqués si vides
  ctaLabel: text(60), ctaUrl: text(500),                               // http(s) vérifié à la publication
});

export const QUIZ_CAPTURE_MODES = ["before_result", "after_result_required", "after_result_optional"] as const;
export const QUIZ_FIELD_MODES = ["hidden", "optional", "required"] as const;
const extraFieldBase = { id, label: text(120), required: z.boolean() };
export const quizExtraFieldSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...extraFieldBase, type: z.literal("text") }),       // réponse : texte court, 300 caractères
  z.strictObject({ ...extraFieldBase, type: z.literal("choice"), options: z.array(text(60)).max(QUIZ_MAX_CHOICE_OPTIONS) }),
]);
export const quizCaptureSchema = z.strictObject({
  mode: z.enum(QUIZ_CAPTURE_MODES),                                    // défaut : "before_result" (comportement v1)
  text: text(600),
  consentLabel: text(400),
  // L'e-mail n'est pas configurable : toujours demandé dès qu'il y a capture
  fields: z.strictObject({ firstName: z.enum(QUIZ_FIELD_MODES), lastName: z.enum(QUIZ_FIELD_MODES), phone: z.enum(QUIZ_FIELD_MODES) }),
  extraFields: z.array(quizExtraFieldSchema).max(QUIZ_MAX_EXTRA_FIELDS).refine(uniqueBy((f) => f.id)),
  heardFrom: quizHeardFromSchema,                                      // inchangé
});

export const quizContentSchema = z.strictObject({
  schemaVersion: z.literal(2),
  introduction: text(2000),
  profiles: z.array(quizProfileSchema).max(QUIZ_MAX_PROFILES),          // ordre du tableau = ordre de définition
  questions: z.array(quizQuestionSchema).max(QUIZ_MAX_QUESTIONS),
  capture: quizCaptureSchema,
});

// Lecture : v1 ou v2, toujours rendue en v2
export const storedQuizContentSchema = z
  .discriminatedUnion("schemaVersion", [quizContentSchemaV1, quizContentSchema])
  .transform((c) => (c.schemaVersion === 1 ? upgradeQuizContentV1(c) : c));
// parseStoredQuizContent(value) = storedQuizContentSchema.safeParse(value) → QuizContent (v2) | null
```

**Conversion `upgradeQuizContentV1`** (pure, testée) : `schemaVersion: 2` ; chaque réponse
`profileId: p` → `profilePoints: [{ profileId: p, points: 1 }]`, `profileId: null` → `[]` ; chaque profil reçoit
`strengths`, `improvements`, `recommendations` vides ; `capture.mode = "before_result"`,
`fields = { firstName: "optional", lastName: "hidden", phone: "hidden" }`, `extraFields = []` ; le reste est copié.
Aucune réécriture SQL : les versions v1 restent v1 en base ; un brouillon v1 est réécrit en v2 au prochain
enregistrement. Équivalence garantie : mêmes réponses → même profil qu'en v1 (test sur un contenu v1 réel).

**Mode de calcul « par plage de score » — révisé le 2026-11-30 (ADR 006).** `schemaVersion` **reste 2** : trois ajouts,
tous avec valeur par défaut (un contenu v2 existant, brouillon ou version publiée, se lit en mode `profiles` sans
réécriture SQL) :

```ts
export const QUIZ_SCORING_MODES = ["profiles", "ranges"] as const;
export const QUIZ_MAX_ANSWER_POINTS = 10;                                  // points globaux d'une réponse : entiers 0..10, pas de négatifs
export const QUIZ_MAX_SCORE = QUIZ_MAX_QUESTIONS * QUIZ_MAX_ANSWER_POINTS; // 300
export const quizScoringSchema = z.strictObject({ mode: z.enum(QUIZ_SCORING_MODES), showScore: z.boolean().default(false) });
export const DEFAULT_QUIZ_SCORING = { mode: "profiles", showScore: false } as const;
export const quizScoreRangeSchema = z.strictObject({                       // bornes incluses
  min: z.number().int().min(0).max(QUIZ_MAX_SCORE), max: z.number().int().min(0).max(QUIZ_MAX_SCORE) });
// quizAnswerSchema  : + points: z.number().int().min(0).max(QUIZ_MAX_ANSWER_POINTS).default(0)   // score global (mode "ranges")
// quizProfileSchema : + scoreRange: quizScoreRangeSchema.nullable().default(null)                // plage du profil (mode "ranges")
// quizContentSchema : + scoring: quizScoringSchema.default(DEFAULT_QUIZ_SCORING)
```

- **Coexistence** : `profilePoints`, `answer.points`, `profile.scoreRange` et `showScore` sont **toujours conservés** ;
  seul `scoring.mode` désigne le jeu lu. Basculer de mode ne supprime ni ne convertit rien ; le moteur, les contrôles,
  le potentiel, l'aperçu et l'Activité ne lisent que le jeu du mode actif. `showScore` n'a d'effet qu'en mode `ranges`.
- `min <= max` d'une plage est un **contrôle de publication** (le brouillon est permissif). Aucune ancienne valeur ne
  change de sens : pas de v3 ; `upgradeQuizContentV1` renseigne les valeurs par défaut.
- Comparaison brouillon / version : sur les contenus **parsés** (les défauts rendent égal un brouillon sans `scoring` et
  la version identique : pas de version fantôme).
- **Dupliquer** copie aussi `scoring`, `points` et `scoreRange` (copie par valeur) ; rien à remapper dans ces champs.

- **Nouveau brouillon** : v2, `scoring: { mode: "profiles", showScore: false }` (révisé le 2026-11-30), `mode: "before_result"`, `firstName: "optional"`, `lastName`/`phone` `"hidden"`.
- **Ordre de définition** : les profils sont ajoutés en fin de tableau et **ne sont pas réordonnables** ; l'index est
  l'ordre de création. Supprimer un profil retire ses entrées des `profilePoints` (`removeProfile`, `quiz-builder.ts`).
- **Dupliquer** : nouveaux UUID pour questions, réponses, profils **et** champs complémentaires ; `profilePoints`
  remappés.
- Taille d'un contenu : ≤ ~90 Ko par construction (30 questions × 8 réponses × 8 profils ; listes ; champs) ;
  Server Action d'enregistrement bornée à 128 Ko (inchangé).
- Texte affiché **comme texte** partout (pas de HTML, pas de Markdown) ; sauts de ligne via `white-space: pre-line`.

## 4. Moteur de calcul (`src/lib/quiz-engine.ts`, fonctions pures, partagées avec l'aperçu) — révisé le 2026-11-29

- `computeResult(content, answerIds: string[])` → `{ ok: true, profileId, answers: [{ questionId, answerId }],
  scores: Record<profileId, number> }` ou `{ ok: false, error: "MISSING" | "UNKNOWN" | "DUPLICATE" | "NO_PROFILE" }` :
  validations inchangées (exactement **une** réponse par question, toutes répondues, identifiants connus, pas de
  doublon) ; score d'un profil = **somme des points** que lui donnent les réponses choisies (entrées vers un profil
  inconnu ignorées ; un profil sans point a 0).
- `pickProfile(profiles, scores)` : **plus haut total**, puis **priorité la plus haute**, puis **plus petit index**.
  Déterministe. Aucun coefficient de question. (Révisé le 2026-11-30 : le mode « plages » existe, voir ci-dessous ; ce
  chemin n'est utilisé qu'en mode `profiles` et reste inchangé.)

**Mode « par plage de score » — révisé le 2026-11-30 (ADR 006)** :
- `quizScoreBounds(content)` → `{ min, max }` : somme, par question, du plus petit / plus grand `answer.points` (question
  sans réponse : 0) ; `max <= 300`.
- `computeResult` renvoie en plus `totalScore: number | null` et `maxScore: number | null` (**`null` en mode
  `profiles`** ; en mode `ranges`, somme des `points` des réponses choisies et `scoreBounds.max`). Les `scores` par profil
  restent calculés. Le profil est choisi selon `content.scoring.mode`.
- `pickProfileByRange(profiles, totalScore)` : profils dont `scoreRange` est non nul et contient le total ; **priorité la
  plus haute, puis plus petit index**. Aucun profil → `{ ok: false, error: "NO_PROFILE" }` (fail secure, jamais de profil
  deviné ; impossible sur une version publiée dont la couverture est contrôlée).
- `rangeCoverage(content)` → `{ min, max, gaps, overlaps, missing, invalid, unreachable }` (parcours des entiers de
  `[min, max]`, ≤ 301) : source unique pour l'éditeur de plages et pour `validateForPublish`. `autoDistributeRanges`
  (interface, `quiz-builder.ts`) répartit `[min, max]` en plages contiguës dans l'ordre de définition.
- Réponses à **choix unique** seulement (inchangé).
- `profilePotential(content)` → `[{ profileId, potential, share }]` : pour chaque profil, somme sur les questions du
  maximum de points qu'il peut y recevoir ; `share` = potentiel / plus haut potentiel. Affiché aux étapes Profils et
  Questions **en mode `profiles` seulement** (révisé le 2026-11-30 : en mode `ranges`, rappel « Score possible : de X à Y ») ; **non bloquant** : `share < 0,5` → mention « peu probable » (déséquilibre).
- `validateForPublish({ title, slug, content, tagIds })` → `PublishIssue[]` (§5) ;
  `QUIZ_BUILDER_STEPS = ["informations", "profils", "questions", "resultats", "capture", "publication"]`.
- `toPublicContent(version)` : **retire** profils, `profilePoints`, `points`, `scoreRange`, `scoring` et `tagId` (révisé le 2026-11-30) ; garde `introduction`, questions
  (`id`, `text`, réponses `id`/`text`) et la capture publique (`mode`, `text`, `consentLabel`, `fields`,
  `extraFields`, `heardFrom`).
- `buildResultView(profile, { isLocked, score })` → `{ title, text, score: { total, max } | null, details: { strengths,
  improvements, recommendations, ctaLabel, ctaUrl } | null }` (révisé le 2026-11-30 : `score` non nul seulement si
  `mode === "ranges" && showScore`, **jamais verrouillé** : il accompagne le titre et le texte) ; `details: null` quand le résultat est verrouillé (capture obligatoire après le résultat,
  §7). Éléments de liste vides filtrés par sécurité (déjà bloqués à la publication).
- `validateCaptureInput(capture, contact)` (partagé navigateur / serveur) : e-mail obligatoire ; champ `hidden` fourni
  → refus ; champ `required` absent ou vide → refus ; téléphone : `phoneSchema` de la Phase 1 et au moins 6 chiffres ;
  champs complémentaires : identifiants de la version, sans doublon, obligatoires présents et non vides, valeur d'une
  liste ∈ ses choix, texte ≤ 300 ; « connu par » comme aujourd'hui. Renvoie les valeurs normalisées et
  `extraFields: [{ id, label, value }]` (libellés tels qu'affichés).
- `buildAnswerSnapshot(content, answers)` → `[{ question, answer }]` (inchangé) ;
  `buildScoreSnapshot(content, scores)` → `[{ profileId, profileName, points }]` trié par points décroissants (utilisé en
  mode `profiles` ; en mode `ranges`, `profileScores` vaut `[]`, révisé le 2026-11-30).

## 5. Contrôles avant publication (bloquants, rattachés à une étape) — révisé le 2026-11-29

| Étape | Contrôle (code) |
|---|---|
| `informations` | titre non vide après `trim` (`TITLE_EMPTY`) ; slug valide (`SLUG_INVALID`, déjà garanti par le CHECK) |
| `profils` | ≥ 1 profil (`NO_PROFILE`) ; chaque profil a un nom (`PROFILE_NAME_EMPTY`) |
| `questions` | ≥ 1 question (`NO_QUESTION`) ; texte de question (`QUESTION_TEXT_EMPTY`) ; ≥ 2 réponses (`TOO_FEW_ANSWERS`) ; aucune réponse vide (`ANSWER_EMPTY`) ; chaque réponse donne **au moins 1 point à un profil existant** (`ANSWER_WITHOUT_POINTS`, remplace `ANSWER_WITHOUT_PROFILE`) ; aucune entrée de `profilePoints` vers un profil supprimé (`ANSWER_UNKNOWN_PROFILE`) ; chaque profil est **obtenable** : au moins une réponse lui donne > 0 (`PROFILE_UNREACHABLE`, déplacé depuis Résultats : c'est ici qu'on le corrige) |
| `resultats` | `resultText` renseigné (`PROFILE_RESULT_EMPTY`) ; `tagId` **existant dans le workspace**, relu en base (`PROFILE_TAG_MISSING`) ; `ctaUrl` en `http(s)` s'il est renseigné (`CTA_URL_INVALID`) et `ctaLabel` avec lui (`CTA_LABEL_EMPTY`) ; aucun élément vide dans forces, axes de progrès, recommandations (`RESULT_ITEM_EMPTY`) ; en mode `after_result_required`, chaque profil a quelque chose à débloquer : un élément de liste ou un appel à l'action (`CAPTURE_NOTHING_LOCKED`) |
| `capture` | `consentLabel` non vide (`CONSENT_LABEL_EMPTY`) ; si `heardFrom.enabled`, ≥ 1 choix (`HEARD_FROM_NO_OPTION`) ; chaque champ complémentaire a un libellé (`EXTRA_FIELD_LABEL_EMPTY`) ; liste de choix : ≥ 2 choix (`EXTRA_FIELD_TOO_FEW_OPTIONS`), non vides et sans doublon (`EXTRA_FIELD_OPTION_INVALID`) |

**Mode `ranges` — révisé le 2026-11-30 (ADR 006).** Ne s'appliquent **pas** : `ANSWER_WITHOUT_POINTS` (0 point est
légitime), `ANSWER_UNKNOWN_PROFILE` et `PROFILE_UNREACHABLE` (ils portent sur `profilePoints`, jeu inactif). En mode
`profiles`, aucun contrôle de plage. Les autres contrôles sont communs. Nouveaux codes, **bloquants**, mode `ranges` seulement :

| Étape | Contrôle (code) |
|---|---|
| `questions` | score maximum nul : aucune réponse ne rapporte de point (`SCORE_ALL_ZERO`) |
| `resultats` | profil sans plage (`RANGE_MISSING`, `profileId`) ; plage invalide, `min > max` (`RANGE_INVALID`, `profileId`) ; scores de `[scoreMin, scoreMax]` couverts par aucun profil (`RANGE_GAP`, **un problème par trou contigu**, message avec l'intervalle et les scores possibles) |

Les plages manquantes ou invalides sont ignorées pour le calcul des trous.

Non bloquant (affiché, jamais dans `PublishIssue`) : potentiel par profil et mention « peu probable » (§4) en mode
`profiles` ; en mode `ranges` (révisé le 2026-11-30), **chevauchement** de plages (départage par priorité, défini) et
**plage jamais obtenue**, signalés dans l'éditeur de plages et rappelés à l'étape Publication.

## 6. Services, Server Actions et rôles

Services dans `src/server/services/quizzes.ts`, `quiz-stats.ts`, `brand-profile.ts`, `public-quiz.ts` ; actions dans
`src/server/actions/quizzes.ts` et `brand-profile.ts`. Toute requête filtre par `ctx.workspaceId`.

| Action | Droit (`permissions.ts`) | Effet |
|---|---|---|
| `listQuizzesAction`, `getQuizAction`, `getQuizStatsAction` | `read` (tous) | Liste (statut, dépublié, modifications non publiées, nombre de terminés), constructeur en lecture, statistiques |
| `createQuizAction` `{ title }` | `write` (editor, admin) | Brouillon, contenu par défaut, slug proposé (`slugify` + suffixe si pris) |
| `updateQuizDraftAction` `{ quizId, title?, slug?, content }` | `write` | Enregistrement automatique (dernier écrit gagne ; `content` validé en **v2 seulement**, révisé le 2026-11-29) ; `has_unpublished_changes = true` si une version existe ; slug refusé si une version existe ; archivé : `FORBIDDEN` |
| `checkSlugAction` `{ slug, quizId? }` | `write` | Disponibilité (unique global), réponse booléenne seulement |
| `duplicateQuizAction` | `write` | Nouveau brouillon : contenu copié avec **nouveaux UUID** (profils remappés ; révisé le 2026-11-29 : `profilePoints` remappés, champs complémentaires renumérotés ; révisé le 2026-11-30 : `scoring`, `points` et `scoreRange` copiés par valeur), titre « (copie) », nouveau slug, sans version ni participation ni Origine |
| `publishQuizAction` | `write` | Transaction : contrôles §5 ; nouvelle version si aucune ou si titre/contenu diffèrent de la dernière (comparaison sur le contenu **converti en v2** : une v1 inchangée ne crée pas de version, révisé le 2026-11-29) ; `consent_version` +1 si le libellé change ; Origine créée à la 1re publication ; `status = published`, `has_unpublished_changes = false`, `first_published_at ??= now` |
| `unpublishQuizAction`, `archiveQuizAction`, `restoreQuizAction` | `delete` (admin) | `published → draft` ; `→ archived` ; `archived → draft` |
| `getQuizDeletionImpactAction`, `deleteQuizAction` | `delete` (admin) | Impact : participations terminées (dont capturées, révisé le 2026-11-29), démarrages et visites perdus ; suppression (cascade versions, visites, participations ; contacts, Étiquettes, Origine, Activités conservés) ; journal `quiz.deleted` |
| `getBrandProfileAction` / `updateBrandProfileAction` / `uploadBrandLogoAction` / `removeBrandLogoAction` | `read` / `configure` (admin) | Upsert de la ligne ; logo : `FormData`, ≤ 256 Kio, type vérifié par les octets magiques (PNG, JPEG, WebP) |

Création d'une Étiquette depuis l'étape Résultats : aujourd'hui réservée à l'admin (`createTagAction`, `configure`).
**Point à arbitrer** (§10).

Logo servi par `GET /api/brand/logo` (session, aperçu du dashboard) et `GET /api/public/q/[slug]/logo` (quiz publié
seulement) : `Content-Type` relu en base, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=86400`,
URL suffixée par `?v=<logo_updated_at>`.

## 7. Page et route publiques — révisé le 2026-11-29 (événement `capture`, ADR 005 §4)

**Lecture** : `src/app/q/[slug]/page.tsx` (hors groupe `(dashboard)`) appelle `getPublicQuiz(slug)` : quiz
`published` + dernière version + profil de marque, en une lecture, avec `select` explicite. Renvoie seulement
`{ versionId, title, introduction, questions (sans profileId, profilePoints ni points), capture (mode, champs, champs complémentaires), brand: { displayName, color, logoUrl } }`.
Slug inconnu, brouillon, dépublié, archivé : **même** page « Ce quiz n'est pas disponible » (statut 404), aucune donnée.

**Écriture** : `POST /api/public/q/[slug]` (`src/app/api/public/q/[slug]/route.ts`), autres méthodes 405.
Ordre des contrôles : méthode → `Content-Type: application/json` (415) → `Origin` égal à l'origine de l'application
(403) → limite globale par IP (429) → taille ≤ 16 Ko (`Content-Length` puis longueur lue, 413) → JSON + Zod **strict**
(400) → quiz publié (404) → limite par IP et par quiz (429, **aucune écriture**) → service.

```ts
// Révisé le 2026-11-29 (ADR 005) : coordonnées regroupées dans `contact`, nouvel événement `capture`
const sessionId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
const traffic = { utm: z.strictObject({ source, medium, campaign, term, content }).partial().optional(), // ≤ 100 chacun
                  referrer: z.string().max(500).optional() };   // le serveur n'en garde que l'hôte
const publicText = (max: number) => z.string().trim().max(max).refine((v) => !v.includes("\0"));
const contact = z.strictObject({
  email: emailSchema,                                            // toujours exigé quand on capture
  firstName: publicText(100).optional(), lastName: publicText(100).optional(), phone: publicText(40).optional(),
  consent: z.boolean(),
  heardFrom: publicText(100).optional(),
  extraFields: z.array(z.strictObject({ fieldId: z.uuid(), value: publicText(300) })).max(5).optional(),
});
z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("visit"), sessionId, ...traffic }),
  z.strictObject({ type: z.literal("start"), sessionId, renderedVersionId: z.uuid(), ...traffic }),
  z.strictObject({ type: z.literal("complete"), sessionId, answerIds: z.array(z.uuid()).min(1).max(30),
    contact: contact.optional(),                                 // exigé avant le résultat, refusé après (contrôle serveur)
    website: z.literal("").optional(), ...traffic }),            // champ piège
  z.strictObject({ type: z.literal("capture"), sessionId, submissionId: z.uuid(), contact,
    website: z.literal("").optional() }),
]);
```
La conformité des coordonnées à la configuration de **la version** (champ masqué, obligatoire, choix) n'est pas
exprimable dans le schéma de route : elle est vérifiée par `validateCaptureInput` (§4) dans le service (400 sinon).

| Événement | Effet | Réponse |
|---|---|---|
| `visit` (ouverture de la page) | `quiz_visits` `ON CONFLICT DO NOTHING` | 204 |
| `start` (premier choix de réponse, et à chaque rechargement) | participation `started` sur la dernière version, idempotente par session (index partiel) | 200 `{ versionId }` ; si la participation est sur une autre version que `renderedVersionId`, `content` public de **sa** version est joint (reprise sans perturbation) |
| `complete`, mode `before_result` | `contact` exigé ; une transaction (ci-dessous) : participation terminée **et** capturée | 200 `{ result }` (résultat complet) |
| `complete`, modes `after_result_*` | `contact` refusé (400) ; participation terminée, **aucune écriture CRM** | 200 `{ result, submissionId }` ; `result.details` nul en `after_result_required` |
| `capture` (modes `after_result_*` seulement ; sinon 400) | une transaction (ci-dessous) : contact, Étiquette, consentement, Activité, `captured_at` | 200 `{ result }` (complet) ; déjà capturée ou participation introuvable : 409 |

**Fin du quiz (`completeQuizSubmission`)**, une seule `db.transaction` :
1. Participation `started` de (quiz, session) lue `FOR UPDATE` ; absente → 409 générique (le client renvoie `start`).
2. Anti-robot : champ piège non vide → 400 sans écriture ; délai `now - started_at` < max(3 s, 1 s × nb questions) → 400.
3. Contenu de **sa** version relu, validé et converti en v2 ; `computeResult` (identifiants seulement, aucun score
   accepté) ; erreur → 400. Mode lu dans **cette version** : `contact` présent / absent conforme au mode, sinon 400.
4. Participation → `completed`, `profile_id`, `answer_ids` (ordre des questions), `completed_at = now()`.
5. Mode `before_result` seulement : `validateCaptureInput` puis **écriture de la capture** (étapes C1 à C5 ci-dessous)
   dans la même transaction, avec `captured_at = completed_at`.
6. Réponse : `buildResultView(profile, { isLocked: mode === "after_result_required", score })` ; plus `submissionId` dans
   les modes après le résultat. **Révisé le 2026-11-30** : à l'étape 3, le profil est choisi selon le mode de calcul **de
   cette version** (points par profil ou plage) ; `score = { total, max }` seulement si `ranges` et `showScore`, sinon
   `null`. Le corps des requêtes (`visit`, `start`, `complete`, `capture`) est **inchangé** : le navigateur n'envoie jamais
   de score, et aucune route ni schéma de route ne change.

**Capture différée (`captureQuizSubmission`)**, une seule `db.transaction` :
1. Participation lue `FOR UPDATE` par (`workspace_id` du quiz, `quiz_id`, `session_id`, `id = submissionId`),
   `status = 'completed'`, `captured_at is null` ; absente, autre session, déjà capturée → 409 (aucune différence
   observable hors de la session elle-même).
2. Anti-robot : champ piège → 400 ; `now - completed_at` < 2 s → 400 ; > 24 h → 409 (lien de capture expiré).
3. Version de la participation relue et convertie ; son mode doit être `after_result_*` (sinon 400) ;
   `validateCaptureInput` (400 si non conforme).
4. **Écriture de la capture** (commune aux deux modes) :
   - C1. `upsertContactInTx(tx, { workspaceId: quiz.workspaceId, userId: null }, { email, firstName, lastName, phone,
     sourceId: quiz.sourceId, consentAt, consentSource }, { origin: "quiz", quizId })` : nouveau → Prospect, première
     Étape, Origine du quiz ; existant → seuls les champs vides complétés (prénom, nom, téléphone compris), rien d'écrasé.
     Un champ `hidden` n'est jamais transmis. `NO_STAGE` → 500 générique, journalisé.
   - C2. Étiquette du profil (`profile_id` de la participation) relue dans le workspace ; `ON CONFLICT DO NOTHING
     RETURNING` ; si créée : `tag_added`.
   - C3. Consentement : comme le 28/11 (rien retiré, champs vides complétés, preuve dans l'Activité).
   - C4. `quiz_completed` (metadata §8), réponses reconstruites depuis `answer_ids` + version (jamais renvoyées par le
     navigateur), scores recalculés par `computeResult` sur ces mêmes identifiants.
   - C5. `update quiz_submissions set captured_at = now(), heard_from = … where id = … and captured_at is null`
     (aucune ligne → rollback, 409) : **une seule capture par participation**.
5. Réponse : résultat complet (révisé le 2026-11-30 : `score` recalculé depuis `answer_ids` et la version, identique à celui
   du résultat initial).

Une participation terminée sans capture (répondante qui ne laisse rien) reste comptée comme terminée ; aucun contact,
aucune Activité. Côté navigateur, `sessionStorage` garde `submissionId`, le résultat affiché et `isCaptured` (aucune
coordonnée) : un rechargement réaffiche le résultat et, s'il n'y a pas eu capture, le formulaire.

Erreur : `{ success: false, error: "Une erreur est survenue, réessayez", code }`, jamais de détail ; journal sans
e-mail ni IP (`quizId`, `workspaceId`, nom d'erreur). Le contexte système n'est construit que par
`resolvePublishedQuiz(slug)` (`server-only`) ; `ContactWriteContext = { workspaceId; userId: string | null }` (ADR 004 §7).

**Limitation de débit** (`src/server/services/rate-limit.ts`, table `public_rate_limits`, fenêtre fixe de 10 min) :
`public:<ipHash>` 300, tous slugs confondus (freine l'énumération d'adresses) ; `quiz-event:<quizId>:<ipHash>` 60 (visit + start) ; `quiz-complete:<quizId>:<ipHash>` 30 (5 à l'origine, relevé le 2026-11-29 : atelier sur un même Wi-Fi, IP partagées des opérateurs mobiles) ; `quiz-capture:<quizId>:<ipHash>` 30 (révisé le 2026-11-29, événement `capture`) ; `ipHash` = HMAC-SHA256 de
l'IP avec `PUBLIC_HASH_SECRET` (nouvelle variable, `.env.example`). IP : premier élément de `x-forwarded-for` si
`TRUST_PROXY=1` (Vercel), sinon `local`. Purge `window_started_at < now() - interval '1 day'` à environ 1 % des appels.

**Proxy** (`src/lib/auth-redirect.ts`) : pages publiques par **préfixe** `/q/` (avec ou sans cookie, jamais redirigées)
et routes API par préfixe `/api/public/` (jamais 401). Tests à ajouter dans `auth-redirect.test.ts` : `/q/talent-impact`
et `/api/public/q/talent-impact` passent sans cookie ; `/q/x` n'est pas redirigé avec cookie ; `/qx`, `/quiz`,
`/api/publicx`, `/api/public-q` restent protégés ; `/api/contacts` reste 401 sans cookie.

**En-têtes** : la page publique garde les en-têtes de sécurité globaux ; `img-src 'self'` suffit (logo servi par nous) ;
lien d'appel à l'action en `target="_blank" rel="noopener noreferrer"`.

## 8. Statistiques et fil d'activité — révisé le 2026-11-29 (ADR 005 §6)

Requêtes (`quiz-stats.ts`), toutes `where workspace_id = ctx.workspaceId and quiz_id = :id` et période (défaut : depuis
`first_published_at`, heure de Paris) :
- Visites : `count(*)` sur `quiz_visits` (`created_at`) ; démarrages : `count(*)` sur `quiz_submissions` (`started_at`) ;
  terminés : `count(*) filter (where status = 'completed')` (`completed_at`) ; taux de complétion = terminés /
  démarrages (0 si aucun). **Définition révisée** : un terminé est une participation arrivée au résultat (profil
  calculé), avec ou sans contact ; en mode `before_result` c'est identique à l'ancienne définition.
- **Contacts capturés** (nouveau) : `count(*) where captured_at is not null` sur la période de `captured_at` (index
  partiel dédié) ; **taux de capture** = capturés / terminés (0 si aucun terminé). Un même e-mail capturé deux fois
  compte deux captures (comme « plusieurs passages »).
- Par profil : `group by profile_id` des terminés (inchangé en mode `ranges` : `profile_id` est renseigné dans les deux
  modes ; pas de score moyen, révisé le 2026-11-30) ; nom pris dans la plus récente version qui contient ce profil.
- Origine du trafic : `group by coalesce(utm_source, referrer_host, 'Lien direct')`, sur visites, terminés **et
  capturés** (nouvelle colonne).
- Liste des quiz : le compteur reste « terminés » ; impact de suppression : terminés dont capturés.

Activité `quiz_completed`, `content` nul, écrite **au moment de la capture** (avant le résultat : à la fin du quiz ;
après : à l'envoi du formulaire ; jamais sans capture), `metadata` :
`{ quizId, quizTitle, versionId, versionNumber, submissionId, profileId, profileName, answers: [{ question, answer }],
profileScores: [{ profileId, profileName, points }], extraFields: [{ id, label, value }], captureMode, completedAt,
capturedAt, heardFrom, utm: { source, medium, campaign, term, content } | null, referrerHost,
consent: { given, at, textVersion, text } }` (nouveaux champs : `profileScores`, `extraFields`, `captureMode`,
`completedAt`, `capturedAt`). **Révisé le 2026-11-30 (ADR 006)** : + `scoringMode` (`"profiles"` | `"ranges"`), `totalScore`
et `maxScore` (nombres en mode `ranges`, `null` en mode `profiles`) ; `profileScores` vaut `[]` en mode `ranges`. Les
Activités déjà écrites ne changent pas : sans `scoringMode`, lecture défensive = `profiles`. Prénom, nom et téléphone vont sur la fiche (champs vides seulement), pas dans le metadata.
Rendu (`activity-helpers.ts`) : « Quiz complété : <quizTitle> — profil <profileName> », dépliable (questions et
réponses, points par profil **ou, en mode `ranges`, « Score : X / max »**, champs complémentaires, « connu par », UTM) ; `contact_created` avec `origin: "quiz"` →
libellé « Quiz ». Lecture défensive (metadata absent ou partiel = libellé seul ; Activités du 28/11 sans les nouveaux
champs affichées comme avant).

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

## 9 bis. Plan de migration `0003_quiz_capture` (ajouté le 2026-11-29, ADR 005 §5, via `/migrate-db`, une transaction)

**À ne générer et appliquer qu'après validation de l'ADR 005 par l'utilisateur.** Le schéma Drizzle est déjà modifié
(`src/db/schema/quizzes.ts`) ; `drizzle-kit generate` produira les opérations 1, 2, 4, 5 et 6 ; l'opération 3
(reprise de données) est **ajoutée à la main** dans le fichier SQL généré.

**Opérations, dans l'ordre :**
1. `ALTER TABLE quiz_submissions ADD COLUMN answer_ids uuid[]` (nullable, sans défaut : modification du catalogue seulement)
2. `ALTER TABLE quiz_submissions ADD COLUMN captured_at timestamp with time zone` (idem)
3. Reprise : `UPDATE quiz_submissions SET captured_at = completed_at WHERE status = 'completed' AND captured_at IS NULL`
   (toutes les participations terminées en v1 ont été capturées avant le résultat) ; `answer_ids` reste nul pour elles
4. `ADD CONSTRAINT quiz_submissions_captured_ck CHECK (captured_at IS NULL OR (status = 'completed' AND captured_at >= completed_at))`
5. `ADD CONSTRAINT quiz_submissions_answer_ids_ck CHECK (answer_ids IS NULL OR (status = 'completed' AND cardinality(answer_ids) BETWEEN 1 AND 30))`
6. `CREATE INDEX quiz_submissions_workspace_quiz_captured_at_idx ON quiz_submissions (workspace_id, quiz_id, captured_at) WHERE captured_at IS NOT NULL`

À vérifier dans le SQL généré : aucune autre instruction (ni `interactions_type_ck`, ni `quiz_submissions_status_ck`,
ni autre table) ; ordre 3 avant 4 conseillé (le CHECK est vrai dans les deux ordres).

**Risques** : faibles. Ajout de colonnes nullables sans défaut = instantané (verrou `ACCESS EXCLUSIVE` bref) ; la reprise
et la validation des CHECK parcourent `quiz_submissions` (quelques centaines de lignes au plus) ; l'index est créé en
transaction (pas `CONCURRENTLY`), acceptable à ce volume. Aucune donnée supprimée. Le contenu jsonb n'est **pas** migré
(conversion v1 → v2 à la lecture, §3).

**Retour arrière** (`drizzle/rollbacks/quiz_capture.sql`) :
`DROP INDEX IF EXISTS quiz_submissions_workspace_quiz_captured_at_idx;`
`ALTER TABLE quiz_submissions DROP CONSTRAINT IF EXISTS quiz_submissions_answer_ids_ck, DROP CONSTRAINT IF EXISTS
quiz_submissions_captured_ck, DROP COLUMN IF EXISTS captured_at, DROP COLUMN IF EXISTS answer_ids;` puis retirer
l'entrée `0003` de `drizzle/meta/_journal.json` et son snapshot. Effet : perte des dates de capture et des réponses
figées ; les participations terminées sans capture redeviennent indiscernables des autres ; contacts et Activités
intacts. **Attention** : le retour arrière du **code** est distinct ; une fois des contenus v2 enregistrés, l'ancien code
ne les lit plus (ADR 005, Conséquences).

**Vérifications après migration** :
- `\d quiz_submissions` : 2 colonnes, 2 CHECK, l'index partiel ; `select count(*) from quiz_submissions where status =
  'completed' and captured_at is distinct from completed_at` = 0 ; `count(*)` de `contacts` et `interactions` inchangés
- En transaction annulée : `captured_at` sur une participation `started` refusé ; `captured_at < completed_at` refusé ;
  `answer_ids = '{}'` refusé ; `answer_ids` sur une `started` refusé
- `npx tsc --noEmit`, `npm run test`, `npm run test:e2e`

## 9 ter. Plan de migration `0004_attribution_canaux` (ajouté le 2026-11-30, ADR 007, via `/migrate-db`, une transaction)

**Une migration est nécessaire. Ne la générer et l'appliquer qu'après validation de l'ADR 007 par l'utilisateur.** Le schéma
Drizzle est déjà modifié (`src/db/schema/contacts.ts`, `src/db/constants.ts`, additif, `npx tsc --noEmit` vert) ;
`drizzle-kit generate` produira les opérations 1 à 3, à relire contre cette liste. Jamais de commande « push » de drizzle-kit.

**Opérations SQL, dans l'ordre :**
1. `ALTER TABLE contacts ADD COLUMN acquisition_channel text` ; `ADD COLUMN acquisition_campaign text` ; `ADD COLUMN is_acquisition_declared boolean DEFAULT false NOT NULL` (défaut constant : modification du catalogue seulement, PostgreSQL 11 et plus ; la base locale est en 16.4)
2. `ADD CONSTRAINT contacts_acquisition_channel_ck CHECK (acquisition_channel IS NULL OR acquisition_channel IN ('facebook','instagram','whatsapp','email','linkedin','youtube','tiktok','search','referral','website','other','direct'))` ; `ADD CONSTRAINT contacts_acquisition_detail_ck CHECK ((acquisition_channel IS NOT NULL OR (acquisition_campaign IS NULL AND NOT is_acquisition_declared)) AND (acquisition_campaign IS NULL OR char_length(acquisition_campaign) BETWEEN 1 AND 100))` (vrais pour toutes les lignes existantes : colonnes à NULL / false)
3. `CREATE INDEX contacts_workspace_channel_created_at_idx ON contacts (workspace_id, acquisition_channel, created_at)`

À vérifier dans le SQL généré : **aucune** instruction sur une autre table, ni sur `contacts_type_ck`, `contacts_email_*`,
`interactions_type_ck` ; aucun paramètre lié vide dans les CHECK (piège déjà rencontré en `0000`).

**Étape de données (après la migration, hors fichier SQL) :** `scripts/backfill-acquisition-channel.ts` (ADR 007 §4), d'abord en
`--dry-run` (rapport : candidats, canaux obtenus, laissés « Non attribué », par workspace), puis exécution réelle sur `blm_dev`,
`blm_test`, puis production.

**Risques** : faibles. Colonnes nullables / défaut constant : instantané (verrou `ACCESS EXCLUSIVE` bref) ; validation des deux CHECK
et création de l'index : un parcours de `contacts` (quelques milliers de lignes au plus), index créé en transaction (pas
`CONCURRENTLY`), acceptable à ce volume. Aucune donnée existante modifiée ni supprimée par la migration ; le script ne modifie
que des contacts à `acquisition_channel IS NULL` créés par un quiz, sans Activité ni changement de `updated_at`. Ordre
impératif : migration avant le code qui lit ou écrit les colonnes ; script après le code qui écrit le canal à la création.

**Retour arrière** (`drizzle/rollbacks/attribution_canaux.sql`, ordre inverse) :
`DROP INDEX IF EXISTS contacts_workspace_channel_created_at_idx;`
`ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_acquisition_detail_ck, DROP CONSTRAINT IF EXISTS contacts_acquisition_channel_ck, DROP COLUMN IF EXISTS is_acquisition_declared, DROP COLUMN IF EXISTS acquisition_campaign, DROP COLUMN IF EXISTS acquisition_channel;`
puis retirer l'entrée `0004` de `drizzle/meta/_journal.json` et son snapshot. Effet : perte des canaux figés, **entièrement
recalculables** pour les contacts créés par un quiz (script de reprise, depuis les Activités, qui ne sont pas touchées) ;
contacts et Activités intacts. Retour arrière de la seule étape de données : remettre à NULL `acquisition_channel` et
`acquisition_campaign` et à `false` `is_acquisition_declared` des contacts où `acquisition_channel IS NOT NULL` (rejouable). Le retour
arrière du **code** est distinct : l'ancien code ignore simplement les colonnes.

**Vérifications après migration** :
- `\d contacts` : 3 colonnes, 2 CHECK, l'index ; aucun contact à canal non nul avant le script ; `count(*)` de `contacts` et `interactions` inchangés
- En transaction annulée : canal `rouge` refusé ; campagne sans canal refusée ; `is_acquisition_declared = true` sans canal refusé ; campagne de 101 caractères refusée ; canal valide + campagne acceptés
- Après le script : les contacts à canal non nul sont exactement ceux dont `contact_created.metadata->>'origin' = 'quiz'` et qui ont une Activité `quiz_completed` ; aucun contact `api`, `manual` ou importé n'a de canal ; un second passage du script : 0 mise à jour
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

**Points à arbitrer ajoutés le 2026-11-29 (ADR 005)** :
7. **Sens de « obligatoire » après le résultat** : titre et texte visibles tout de suite ; listes (forces, axes de
   progrès, recommandations) et appel à l'action débloqués à l'envoi du formulaire. Facultatif : tout visible, lien
   « Non merci ».
8. **Listes du résultat** reprises de Leadora : forces, axes de progrès, recommandations, facultatives, 5 éléments au
   plus chacune (pas de description de profil, pas de couleur de profil).
9. **Réponses figées sur la participation** (`answer_ids`, révise ADR 004 §4) plutôt que renvoyées par le navigateur à la
   capture ; capture différée acceptée pendant 24 h.

**Points à arbitrer ajoutés le 2026-11-30 (ADR 006)** :
10. **Chevauchement des plages** : avertissement non bloquant (proposé) ; les trous, eux, bloquent.
11. **Bornes** : points de réponse 0 à 10 sans négatifs, couverture exigée sur le score atteignable `[min, max]` (proposé),
    plutôt que −100..100 et `[0, max]` comme Leadora.
12. **Affichage du score** réservé au mode plages (proposé) ; second jeu de points en mode profils écarté.

**Points à arbitrer ajoutés le 2026-11-30 (ADR 007, épic 2.5)** :
13. **Entonnoir en canal observé**, canal déclaré (« connu par ») réservé au premier canal du contact (recommandé).
14. **Reprise par script TypeScript** limitée aux contacts créés par un quiz, hors fichier SQL (recommandé).
15. **CHECK sur la liste fermée des canaux**, et `utm_medium` reconnu même sans `utm_source` (recommandé).

## 11. Épic 2.5 — Attribution (révisé le 2026-11-30, ADR 007, cadrage : `phase-2-prd.md` §3)

### 11.1 Fichiers à créer ou modifier (conception, aucun code applicatif écrit)

| Fichier | Rôle |
|---|---|
| `src/db/constants.ts`, `src/db/schema/contacts.ts` | **Déjà faits** : `ACQUISITION_CHANNELS`, 3 colonnes, 2 CHECK, 1 index |
| `src/lib/channel.ts` (+ test) | `resolveChannel`, `resolveObservedChannel`, `normalizeToken`, `normalizeCampaign`, table d'alias (ADR 007 §1) |
| `src/lib/labels.ts` | `CHANNEL_LABELS` (libellés français), « Non attribué » |
| `src/server/services/contacts.ts` | `upsertContactInTx(…, acquisition?)` : écrit les 3 colonnes à la création seulement ; `getContact` renvoie `acquisition: { channel, campaign, isDeclared } \| null` |
| `src/server/services/public-quiz.ts` | calcule le canal avant l'upsert ; `metadata` de `quiz_completed` : `channel`, `channelDeclared`, `campaign` |
| `src/server/services/attribution.ts` (+ tests) | `getAttributionStats(ctx, period)` ; agrégation en deux temps partagée avec `quiz-stats.ts` |
| `src/server/services/quiz-stats.ts` | « Origine du trafic » par canal (`traffic[].channel`) |
| `src/server/schemas/contact-filters.ts`, `services/contact-filters.ts` | facette `channels` (`none` = Non attribué), paramètre d'URL `channel`, `hasActiveContactFilters` |
| `src/server/schemas/dashboard-period.ts` | **réutilisé tel quel** |
| `scripts/backfill-acquisition-channel.ts` | reprise (ADR 007 §4) |
| page `/attribution` (groupe dashboard) | remplace `src/app/apercu/attribution/` et `src/mocks/attribution.ts` ; fiche : ligne « Canal » ; `activity-helpers.ts` : canal du passage |

### 11.2 Contrat de lecture (`getAttributionStats`)

Entrée : `WorkspaceContext` (droit `read`) + `DashboardPeriod` déjà validée (jours civils de Paris, bornes incluses). Sortie :
`{ rows: { channel: AcquisitionChannel | null; visits; starts; completions; captures; newContacts; clients }[]; total }` ;
`channel: null` = « Non attribué » (passages toujours à 0). Lignes triées par `newContacts` décroissant, puis visites, puis libellé ;
seules les lignes ayant au moins une valeur non nulle sont renvoyées. La conversion (`clients / newContacts`) et le « — » sont
calculés à l'affichage (jamais de division par zéro). Lot 2 : `getAttributionCampaigns(ctx, period)` regroupe par (canal, campagne
normalisée) ; passages sans `utm_campaign` = « Sans campagne » ; contacts via `acquisition_campaign`.

### 11.3 Requêtes (toutes `workspace_id = ctx.workspaceId`)

- Passages : quatre `GROUP BY lower(btrim(utm_source)), lower(btrim(utm_medium)), lower(btrim(referrer_host))` en parallèle (`Promise.all`, comme `quiz-stats.ts`) sur `quiz_visits.created_at`, `quiz_submissions.started_at`, `quiz_submissions.completed_at` (`status = 'completed'`) et `quiz_submissions.captured_at` ; bornes `>= début Paris` et `< début du jour suivant Paris` ; groupes passés à `resolveObservedChannel` puis additionnés.
- Contacts : `GROUP BY acquisition_channel` sur `contacts.created_at` (mêmes bornes), `count(*)` et `count(*) FILTER (WHERE type IN ('client','student'))` ; index `contacts_workspace_channel_created_at_idx`.
- Cohérence : sur une période explicite, la somme des lignes égale la somme de `getQuizStats` de chaque quiz pour visites, démarrages, terminés et capturés (test Vitest sur un parcours connu).
- Quiz supprimé : ses passages disparaissent (cascade) ; contacts, canaux et Activités restent (PRD §3.5).

### 11.4 Tests exigés (agent `qa`)

Vitest : `resolveChannel` (priorité 1 à 6, `fb` / `Facebook` / ` FACEBOOK ` / `l.facebook.com`, source inconnue donne `other`, medium sans source, référent interne ignoré, hôte inconnu donne `website`, `google.fr`, « Sur Facebook » déclaré, plusieurs canaux dans le texte donnent `direct`, entrées nulles ou très longues) ; `normalizeCampaign` ; canal figé non écrasé (contact existant avec ou sans canal, second passage, course d'insertion) ; `POST /api/contacts` et import : canal NULL ; reprise (candidats, idempotence, contact importé jamais touché, `updated_at` inchangé) ; bornes de période et fuseau de Paris ; filtre `channel` combiné aux autres facettes ; Segment ancien sans `channels` rechargé sans critère invalide ; cohérence tableau / statistiques ; isolation (ADR 007 §7) ; rôles. Playwright : parcours `utm_source=facebook`, fiche, tableau, filtre, second passage par un autre canal, 360 px.

### 11.5 Précisions apportées au PRD §3 (aucune ne contredit une décision validée)

- `utm_medium` reconnu **sans** `utm_source` donne aussi le canal ; un medium seul non reconnu est ignoré.
- Colonnes « passage » en canal **observé** ; le canal déclaré ne porte que « Nouveaux contacts », le filtre et la fiche (ADR 007 §5).
- La reprise ne vise que les contacts **créés par un quiz** (Activité `contact_created` d'origine `quiz`), pour ne jamais attribuer un contact importé qui aurait repassé ensuite par un quiz.
- « Élève » est le Type `student` (`CONTACT_TYPES`) : « Clients » = types `client` et `student`.
