# Phase 1 — CRM (fondation) — Spécification technique

**Projet :** BLM Consulting — plateforme de gestion tout-en-un pour coachs, formateurs et entrepreneurs en ligne
**Stack :** Next.js (App Router), BetterAuth + plugin *organization*, Drizzle ORM + `drizzle-kit`, PostgreSQL (Docker en local), Tailwind CSS, shadcn/ui, Zod — voir `docs/adr/001-stack-auth-donnees.md`
**Statut :** Phase 1 sur 7 — fondation obligatoire avant toute autre phase
**Documents liés :** `docs/phases/phase-1-prd.md` (comportements, règles métier, écrans), `docs/TASKS.md` (backlog), `docs/reference/phase-1-spec-supabase-original.md` (version d'origine, archivée)

> Convention de langue : identifiants en **anglais** dans le code et la base (tables et colonnes en snake_case, exposées en camelCase côté TypeScript) ; interface en **français** (vocabulaire du PRD Phase 1 §2) ; URLs en **français**.

---

## 1. Objectif de la phase

Créer le **réceptacle central de données** que toutes les phases suivantes (Lead Magnet Manager, email marketing, prise de RDV, réseaux sociaux, formations, blog) viendront alimenter ou consulter. À la fin de cette phase, on doit pouvoir :

- Créer, consulter, modifier et segmenter des contacts (Prospects, Clients, Élèves)
- Visualiser un parcours commercial en mode Kanban
- Importer les ~5000 contacts email existants (actuellement non segmentés)
- Historiser toute interaction avec un contact (Activités)

## 2. Décision d'architecture critique : multi-tenant dès le départ

Le produit final sera vendu à d'autres coachs et solopreneurs. Retrofitter le multi-tenant sur des données réelles coûterait bien plus cher que de le prévoir maintenant.

**Principe retenu (PRD central §4 et §8, sans exception) :** chaque table métier porte une colonne `workspace_id`, y compris les tables de liaison (`contact_tags`) et l'historique (`interactions`). Aujourd'hui un seul workspace existe (celui de Medo) ; demain chaque client obtient le sien sans changement de structure.

**Le workspace est fourni par BetterAuth.** Un workspace = une *organization* du plugin *organization* (ADR 001). Les tables `organization`, `member` et `invitation` (et `user`, `session`, `account`) sont générées par la CLI BetterAuth puis intégrées au schéma Drizzle ; **elles ne sont pas redéfinies ici**. Dans le code, `workspace_id` référence `organization.id`.

**Isolation en deux temps (ADR 001) :**
1. **Dès l'épic 1.6** : filtre `workspaceId` applicatif obligatoire dans chaque requête, plus clés étrangères composites (voir §3), plus un test d'isolation inter-workspace.
2. **Ensuite** : RLS PostgreSQL en défense en profondeur (plan en §4, non implémenté dans cette phase tant que la compatibilité du pooling de l'hébergeur n'est pas vérifiée).

**Identifiants :** UUID partout, y compris pour les tables BetterAuth (génération d'UUID à configurer côté BetterAuth — option de génération d'identifiants de la base ; à vérifier dans sa documentation lors de `/setup-auth`).

**Rôles du workspace :** `admin`, `editor` (éditeur), `viewer` (lecture seule), à déclarer via le contrôle d'accès du plugin *organization* (les rôles par défaut du plugin sont différents ; le rôle attribué au créateur du workspace doit être `admin`). Le champ `plan` de l'original est abandonné.

## 3. Modèle de données (spécification Drizzle / PostgreSQL)

Les extraits ci-dessous décrivent colonnes, types, contraintes et index ; ce n'est pas le fichier de schéma. Ils sont destinés à `src/db/schema/` (un fichier par domaine). Les colonnes sont écrites en camelCase TypeScript avec leur nom SQL snake_case.

Conventions communes :
- `id uuid primary key default gen_random_uuid()`
- `workspaceId` = `uuid('workspace_id').notNull().references(() => organization.id, { onDelete: 'cascade' })`
- `createdAt` = `timestamp('created_at', { withTimezone: true }).notNull().defaultNow()`
- `updatedAt` (quand présent) = `timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date())`. `$onUpdate` est appliqué par Drizzle côté application : toute écriture hors Drizzle (SQL brut, script) doit positionner `updated_at` elle-même.
- Valeurs énumérées : colonne `text` + contrainte `CHECK` (liste exportée en constante TypeScript, source unique pour Zod et la base). Ajouter une valeur = migration du CHECK, sans type enum PostgreSQL à altérer.

### 3.1 Tables parentes

```ts
// Origines (alimentées par l'import et par les phases futures)
export const sources = pgTable('sources', {
  id, workspaceId, createdAt,
  name: text('name').notNull(),           // ex. « Import du 22/10/2026 », « Quiz Talent Impact »
  type: text('type').notNull(),           // CHECK in: quiz, form, webinar, challenge, appointment, manual_import, manual_entry, social_network
}, (t) => [
  unique('sources_workspace_name_uq').on(t.workspaceId, t.name),
  unique('sources_workspace_id_uq').on(t.workspaceId, t.id),   // cible des FK composites
]);

// Étapes du parcours commercial, personnalisables par workspace
export const pipelineStages = pgTable('pipeline_stages', {
  id, workspaceId, createdAt, updatedAt,
  name: text('name').notNull(),           // ex. « Nouveau », « Contacté », « Qualifié », « Client », « Élève actif »
  position: integer('position').notNull(),
  color: text('color').notNull().default('#888888'),   // CHECK ~ '^#[0-9a-fA-F]{6}$'
}, (t) => [
  unique('pipeline_stages_workspace_name_uq').on(t.workspaceId, t.name),
  unique('pipeline_stages_workspace_id_uq').on(t.workspaceId, t.id),
  index('pipeline_stages_workspace_position_idx').on(t.workspaceId, t.position),
]);

// Étiquettes de segmentation libres
export const tags = pgTable('tags', {
  id, workspaceId, createdAt,
  name: text('name').notNull(),
  color: text('color').notNull().default('#888888'),   // même CHECK hexadécimal
}, (t) => [
  unique('tags_workspace_name_uq').on(t.workspaceId, t.name),
  unique('tags_workspace_id_uq').on(t.workspaceId, t.id),
]);
```

Notes :
- `position` n'est pas unique : le réordonnancement se fait en une transaction qui réécrit toutes les positions du workspace ; le tri est `(position, id)`.
- Les contraintes d'unicité `(workspace_id, id)` sont redondantes avec la clé primaire pour l'unicité, mais **nécessaires** comme cibles des clés étrangères composites.
- Unicité des noms : comparaison sensible à la casse en base ; le service normalise par `trim` et l'action refuse un nom qui ne diffère que par la casse (vérification applicative, ou index unique sur `lower(name)` si l'on veut le garantir en base — voir points ouverts).

### 3.2 Contacts

```ts
export const contacts = pgTable('contacts', {
  id, workspaceId, createdAt, updatedAt,
  email: text('email').notNull(),                  // normalisé : lower + trim (voir ci-dessous)
  firstName: text('first_name'),
  lastName: text('last_name'),
  phone: text('phone'),
  type: text('type').notNull().default('prospect'), // CHECK in: prospect, client, student
  sourceId: uuid('source_id'),                      // Origine : définie à la création, lecture seule ensuite
  pipelineStageId: uuid('pipeline_stage_id'),       // Étape
  leadScore: integer('lead_score').notNull().default(0),  // Score : saisie manuelle, CHECK >= 0
  consentAt: timestamp('consent_at', { withTimezone: true }),  // null = consentement inconnu
  consentSource: text('consent_source'),            // ex. « import », « quiz:talent-impact » ; null si inconnu
  notes: text('notes'),                             // « Notes libres », sauvegarde automatique
}, (t) => [
  unique('contacts_workspace_email_uq').on(t.workspaceId, t.email),
  unique('contacts_workspace_id_uq').on(t.workspaceId, t.id),
  check('contacts_email_normalized_ck', sql`${t.email} = lower(btrim(${t.email}))`),
  check('contacts_email_not_empty_ck', sql`length(${t.email}) > 0`),
  foreignKey({ columns: [t.workspaceId, t.sourceId], foreignColumns: [sources.workspaceId, sources.id] })
    .onDelete('restrict'),
  foreignKey({ columns: [t.workspaceId, t.pipelineStageId], foreignColumns: [pipelineStages.workspaceId, pipelineStages.id] })
    .onDelete('restrict'),
  index('contacts_workspace_stage_idx').on(t.workspaceId, t.pipelineStageId),
  index('contacts_workspace_created_at_idx').on(t.workspaceId, t.createdAt.desc()),
  index('contacts_workspace_type_idx').on(t.workspaceId, t.type),
  index('contacts_workspace_source_idx').on(t.workspaceId, t.sourceId),
  index('contacts_workspace_name_idx').on(t.workspaceId, t.lastName, t.firstName),
]);
```

Règles portées par le modèle :
- **Emails normalisés** : le service applique `z.string().trim().toLowerCase().email()` avant toute écriture (création, mise à jour, import, `POST /api/contacts`). La contrainte `CHECK email = lower(btrim(email))` est un filet de sécurité : si un chemin d'écriture oublie la normalisation, la base refuse au lieu de créer un doublon invisible.
- **Unicité `(workspace_id, email)`** : garantit « Impossible de créer deux contacts avec le même email dans un même workspace » et sert de cible à `onConflictDoNothing` (import) et à l'upsert (`POST /api/contacts`). L'index unique sert aussi la recherche par email exacte.
- **Clés étrangères composites** : un contact ne peut référencer qu'une origine ou une étape du **même** workspace, même en cas de bug applicatif. Si `source_id` ou `pipeline_stage_id` est `null`, la contrainte n'est pas évaluée (comportement `MATCH SIMPLE`), `workspace_id` restant non nul.
- **`on delete restrict` sur l'étape** : une étape portant des contacts ne peut pas être supprimée (PRD §4). L'action `deletePipelineStage` vérifie d'abord le nombre de contacts pour renvoyer un message explicite ; la contrainte reste le filet de sécurité. De même pour les origines (aucune suppression d'origine n'est exposée en Phase 1).
- **Recherche nom/email** : `ILIKE '%terme%'` sur `first_name`, `last_name`, `email` dans le périmètre du workspace ; suffisant pour ~5000 lignes. Si la volumétrie grandit : extension `pg_trgm` et index GIN, via `/migrate-db`.
- **Suppression** : définitive (pas de corbeille en Phase 1, pas de soft-delete → pas d'ADR requis).
- `lead_score` : champ manuel, sans calcul automatique (PRD §4). **Affiché et modifiable sur la fiche contact** (décision validée le 22/10/2026) ; absent de la Liste et du Kanban.

### 3.3 Liaison contacts ↔ étiquettes

```ts
export const contactTags = pgTable('contact_tags', {
  workspaceId,                                       // obligatoire (règle PRD central, aucune exception)
  contactId: uuid('contact_id').notNull(),
  tagId: uuid('tag_id').notNull(),
  createdAt,
}, (t) => [
  primaryKey({ columns: [t.contactId, t.tagId] }),
  foreignKey({ columns: [t.workspaceId, t.contactId], foreignColumns: [contacts.workspaceId, contacts.id] })
    .onDelete('cascade'),   // supprimer un contact supprime ses liaisons
  foreignKey({ columns: [t.workspaceId, t.tagId], foreignColumns: [tags.workspaceId, tags.id] })
    .onDelete('cascade'),   // supprimer une étiquette retire seulement les liaisons
  index('contact_tags_workspace_tag_idx').on(t.workspaceId, t.tagId, t.contactId),  // filtre par étiquette
]);
```

Table de jointure explicite (plutôt qu'une relation implicite) car elle doit porter `workspace_id` et les clés composites.

### 3.4 Interactions (Activités)

```ts
export const interactions = pgTable('interactions', {
  id, workspaceId, createdAt,
  contactId: uuid('contact_id').notNull(),
  type: text('type').notNull(),            // CHECK in la liste ci-dessous
  content: text('content'),                // texte libre : contenu d'une note, résumé affichable
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),   // extensible, typé par convention (type + metadata)
  createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),  // nullable : actions système
}, (t) => [
  foreignKey({ columns: [t.workspaceId, t.contactId], foreignColumns: [contacts.workspaceId, contacts.id] })
    .onDelete('cascade'),   // supprimer un contact supprime son historique
  index('interactions_contact_created_at_idx').on(t.contactId, t.createdAt.desc()),
  index('interactions_workspace_type_idx').on(t.workspaceId, t.type),   // utile dès la Phase 3 (déclencheurs)
]);
```

Valeurs de `type` :
- **Phase 1** : `contact_created`, `stage_changed`, `note`
- **Réservées aux phases futures** (autorisées par le CHECK pour éviter une migration dès la Phase 2, jamais écrites en Phase 1) : `email_sent`, `appointment_booked`, `purchase`, `quiz_completed`, `call`

Conventions de `metadata` en Phase 1 : `stage_changed` → `{ "fromStageId": uuid | null, "toStageId": uuid, "fromStageName": string, "toStageName": string }` (les noms sont copiés pour que l'historique reste lisible après renommage ou suppression d'une étape) ; `contact_created` → `{ "origin": "manual" | "import" | "api" }`. `created_by` référence la table utilisateur de BetterAuth ; `null` pour les actions système (import, API externe).

### 3.5 Relations et règles `on delete` (récapitulatif)

| Relation | Règle | Effet |
|---|---|---|
| `*.workspace_id` → `organization.id` | cascade | supprimer un workspace supprime toutes ses données |
| `contacts` → `pipeline_stages` | **restrict** | étape non supprimable si des contacts y sont rattachés |
| `contacts` → `sources` | restrict | une origine utilisée n'est pas supprimable |
| `contact_tags` → `contacts` | cascade | supprimer un contact retire ses liaisons |
| `contact_tags` → `tags` | cascade | supprimer une étiquette retire les liaisons, jamais les contacts |
| `interactions` → `contacts` | cascade | supprimer un contact supprime son historique |
| `interactions.created_by` → `user.id` | set null | l'historique survit à la suppression d'un utilisateur |

Toutes les relations entre tables métier passent par des clés étrangères **composites** `(workspace_id, id)`.

### 3.6 Valeurs par défaut du workspace (onboarding)

À la première connexion, un service `provisionWorkspace(userId)` crée en **une transaction** : l'organization (le créateur reçoit le rôle `admin`), les 5 étapes (`Nouveau`, `Contacté`, `Qualifié`, `Client`, `Élève actif`, positions 0 à 4), les 3 étiquettes (`Chaud`, `Tiède`, `Froid`) et l'origine par défaut « Saisie manuelle » (`sources`, type `manual_entry`). Il est **idempotent** (un utilisateur ayant déjà un workspace n'en reçoit pas un second) et déclenché par un hook BetterAuth après création de l'utilisateur ou à la première session (mécanisme exact à fixer lors de `/setup-auth`). Étapes et étiquettes par défaut sont ensuite éditables et supprimables.

### 3.7 Migrations

Schéma initial puis évolutions uniquement via `/migrate-db` (jamais `drizzle-kit push`). `drizzle-kit` ne génère pas de rollback : un script écrit à la main est placé dans `drizzle/rollbacks/<nom>.sql` avant chaque migration. Les contraintes `CHECK` et les clés étrangères composites sont écrites dans le schéma Drizzle ; les relire dans le SQL généré avant application.

## 4. Sécurité

### 4.1 Niveau 1 — filtre applicatif (obligatoire dès l'épic 1.6)

- **Contexte workspace** : un helper unique (ex. `getWorkspaceContext()` dans `src/server/`) lit la session BetterAuth, résout l'organization active, **vérifie que l'utilisateur en est membre** et renvoie `{ userId, workspaceId, role }`. Le `workspaceId` n'est **jamais** lu depuis l'input client.
- Toute requête (`select`, `update`, `delete`, jointure) contient `eq(table.workspaceId, ctx.workspaceId)` dans sa clause `where`, y compris sur `interactions` et `contact_tags`. Jamais de `where(eq(id))` seul (IDOR). `select` explicite, jamais l'objet complet.
- Les identifiants fournis par le client pour des objets liés (`tagId`, `pipelineStageId`, `sourceId`, `contactIds`) sont vérifiés comme appartenant au workspace ; les clés composites sont le second verrou.
- Réponse « Introuvable » identique qu'une ressource n'existe pas ou appartienne à un autre workspace.
- **Autorisation par rôle** (matrice validée le 22/10/2026) : `viewer` = lecture seule ; `editor` = lecture + écriture sur contacts, étiquettes, notes, import ; `admin` = tout, y compris suppression de contacts, gestion des étapes et des membres.
- **Test d'isolation inter-workspace (Vitest, sur une base de test)** : deux workspaces A et B avec utilisateurs distincts ; pour chaque action des domaines contacts, étapes, étiquettes, interactions et import, vérifier que A ne peut ni lire, ni modifier, ni supprimer, ni lier une ressource de B (échec `NOT_FOUND`), et qu'une liaison inter-workspace tentée directement en SQL est refusée par les clés composites. Ce test est un critère de fin d'épic 1.6.
- Journalisation (logger structuré, sans email ni nom en production) des actions sensibles : suppression de contact, suppression d'étape ou d'étiquette, import.

### 4.2 Niveau 2 — RLS PostgreSQL (plan, non implémenté en Phase 1 tant que non validé)

- Politiques déclarées dans le schéma Drizzle (`pgPolicy`), `ENABLE` et `FORCE ROW LEVEL SECURITY` sur chaque table métier, condition `workspace_id = current_setting('app.workspace_id')::uuid`.
- Helper `withWorkspace(workspaceId, fn)` : ouvre une transaction, exécute `set_config('app.workspace_id', $1, true)` (local à la transaction), puis exécute `fn(tx)`. Toute requête métier passe par lui.
- Rôle applicatif PostgreSQL **non-superuser, non propriétaire des tables** (un superuser ou propriétaire contourne le RLS) ; un rôle distinct pour les migrations.
- Préalable bloquant : compatibilité avec le pooling de connexions de l'hébergeur de production (mode *transaction pooling* compatible avec `set_config(..., true)` ; mode *session* à éviter pour cet usage). À vérifier au choix de l'hébergeur (ADR 001, point 3).
- Le filtre applicatif du niveau 1 reste en place : le RLS est une défense en profondeur, pas un remplacement. Le test d'isolation est rejoué avec le rôle applicatif.

### 4.3 Règles transverses

Ordre de chaque Server Action (`.claude/rules/security.md`) : session et contexte workspace → validation Zod → autorisation par rôle et vérification d'appartenance → logique → `revalidatePath()` → `Result`. Messages d'erreur génériques avec `code` (`UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION`, `NOT_FOUND`, `DUPLICATE`, `STAGE_NOT_EMPTY`, `NO_STAGE`, `INTERNAL`). En-têtes de sécurité dans `next.config`. Rate limiting sur l'authentification et sur `POST /api/contacts`.

## 5. Fonctionnalités du module (interface)

| Fonctionnalité | Description | Priorité |
|---|---|---|
| Liste des contacts | Tableau (TanStack Table) filtrable (Type, Origine, Étiquette, Étape), recherche nom/email en temps réel, tri (date de création, nom), pagination côté serveur, sélection multiple | Essentielle |
| Actions groupées | Ajouter une étiquette, changer l'étape, exporter la sélection (pas de suppression en masse) | Essentielle |
| Parcours commercial (Kanban) | Colonnes = étapes, cartes, compteur par colonne, glisser-déposer qui change l'étape et crée une Activité `stage_changed`, mêmes filtres que la Liste | Essentielle |
| Fiche contact | Coordonnées éditables en ligne, Type et Étape en menus déroulants, Étiquettes, Origine en lecture seule, Score (saisie manuelle), Notes libres en sauvegarde automatique, fil d'Activités, suppression avec confirmation | Essentielle |
| Création manuelle | Formulaire (email obligatoire, prénom, nom, téléphone, type, étape initiale) ; email existant → blocage et lien vers la fiche ; origine « Saisie manuelle » attribuée automatiquement ; refus si le workspace n'a aucune étape | Essentielle |
| Import CSV | Dépôt, mapping, aperçu de 5 lignes, import par lots avec progression, rapport créés / doublons / erreurs, détail des erreurs téléchargeable | Essentielle (dette actuelle) |
| Export CSV | Export des contacts sélectionnés ou du résultat filtré | Secondaire |
| Configuration des étapes et des étiquettes | CRUD, réordonnancement et couleur des étapes | Essentielle |
| Fusion de doublons | Hors périmètre | Phase 2+ |

États d'interface (liste vide, colonne vide, squelettes de chargement, recherche sans résultat, rapport d'import) : voir PRD Phase 1 §5.

### 5.1 Import de 5000 lignes : approche retenue

1. **Parsing CSV côté client** (fichier, mapping des colonnes et aperçu des 5 premières lignes, tous dans le navigateur).
2. Envoi par **lots d'environ 500 lignes** à une Server Action, séquentiellement ; la barre de progression suit les lots terminés.
3. Chaque lot : revalidation Zod complète côté serveur (email normalisé et valide, longueurs maximales ; le client n'est pas digne de confiance), puis **une transaction** : insertion avec `onConflictDoNothing({ target: [workspaceId, email] })` et `returning`, puis insertion des Activités `contact_created` pour les seules lignes réellement insérées. Doublons du lot = lignes valides − lignes insérées (couvre aussi les doublons à l'intérieur du fichier).
4. Rapport **cumulé** côté client (créés / doublons ignorés / erreurs) ; les lignes invalides sont écartées sans interrompre le reste, avec numéro de ligne d'origine et motif ; le détail est téléchargeable en CSV, généré côté client.

*Justification :* le corps d'une Server Action est limité (1 Mo par défaut) et une action unique de plusieurs minutes empêcherait toute progression ; des lots de 500 lignes (~100 Ko, ~5000 paramètres SQL, très en deçà de la limite de 65 535) restent rapides, atomiques par lot et ré-essayables sans risque grâce à `onConflictDoNothing`. Un échec réseau sur un lot n'invalide pas les précédents : le rapport indique jusqu'où l'import est allé, et relancer le même fichier ne crée que le reste (les doublons sont ignorés).

**Origine :** `startContactImport({ fileName })` crée une ligne `sources` de type `manual_import`, nommée avec la date et l'heure (ex. « Import manuel du 22/10/2026 14:32 », l'heure garantit l'unicité du nom dans le workspace), et renvoie son `id` ; chaque lot le reçoit et le rattache à tous les contacts insérés. Le serveur vérifie à chaque lot que cette source appartient au workspace et est de type `manual_import`.

**Étape et consentement des contacts importés :** étape = première étape du workspace (par position) — si le workspace n'a aucune étape, l'import est refusé (`NO_STAGE`) avec un message explicite ; `consent_at` et `consent_source` = `null` (consentement inconnu).

### Dépendances à valider via `dependency-guard` (aucune n'est installée par cette spec)

- Bibliothèque de parsing CSV côté client (ex. Papa Parse), à défaut un parseur maison
- Bibliothèque de glisser-déposer pour le Kanban (le template fournit `@dnd-kit/react`)
- Si absentes du projet au moment de l'implémentation : `@tanstack/react-table`, `zustand`, `react-hook-form` + `@hookform/resolvers` (imposés par `.claude/rules/code-style.md`)

## 6. Routes et Server Actions

Conformément à `api-conventions.md`, la logique passe par des **Server Actions par domaine** (`src/server/actions/`, un fichier par domaine) qui appellent des services (`src/server/services/`) ; toutes retournent `Result<T>`. Les routes HTTP sont réduites au strict nécessaire.

| Fichier | Actions (verbe + entité) | Rôle minimal |
|---|---|---|
| `contacts.ts` | `listContacts` (filtres, tri, recherche, pagination), `getContact`, `createContact`, `updateContact` (coordonnées, type, score), `updateContactNotes`, `changeContactStage` (Kanban et fiche : met à jour l'étape et crée `stage_changed` dans la même transaction), `bulkChangeContactStage`, `deleteContact`, `exportContacts` | lecture : viewer ; écriture : editor ; suppression : admin |
| `pipeline-stages.ts` | `listPipelineStages`, `createPipelineStage`, `updatePipelineStage` (nom, couleur), `reorderPipelineStages`, `deletePipelineStage` (refus `STAGE_NOT_EMPTY` si des contacts y sont rattachés) | lecture : viewer ; écriture : admin |
| `tags.ts` | `listTags`, `createTag`, `updateTag`, `deleteTag`, `addTagToContact`, `removeTagFromContact`, `bulkAddTag` | lecture : viewer ; liaison : editor ; gestion du catalogue : admin |
| `interactions.ts` | `listInteractions` (par contact, ordre antéchronologique, pagination par curseur), `createNote` | lecture : viewer ; note : editor |
| `import.ts` | `startContactImport`, `importContactsBatch` (≤ 500 lignes, validé par Zod `.max(500)`) | editor |

Détails :
- Les entrées sont typées `unknown` puis validées par Zod ; les schémas Zod partagent les constantes de valeurs (`type`, etc.) avec le schéma Drizzle.
- Création du contact (action ou API) : contact + Activité `contact_created` dans **une transaction**. Création manuelle : origine = source `manual_entry` du workspace, étape = celle choisie (la première par défaut) ; workspace sans étape → `code: 'NO_STAGE'`. Doublon d'email : violation d'unicité `23505` interceptée → `code: 'DUPLICATE'` avec l'`id` du contact existant, pour proposer « Ce contact existe déjà → Voir la fiche ».
- Changement d'étape : si l'étape cible est identique, aucune Activité n'est créée. Vérification que l'étape appartient au workspace.
- Toute mutation appelle `revalidatePath()` (`/contacts`, `/parcours`, `/contacts/[id]` selon le cas).
- `exportContacts` renvoie le CSV sous forme de texte (réponse non limitée comme le corps de requête) ; au plus ~5000 lignes, `select` explicite, valeurs préfixées contre l'injection de formules tableur.

### 6.1 Routes HTTP

| Route | Usage |
|---|---|
| `POST /api/contacts` | **Contrat d'upsert par email** pour les phases futures (Lead Magnet Manager, RDV, Formations) ; aussi utilisable en interne |
| *(aucune autre en Phase 1)* | L'import passe par des Server Actions (§5.1). Une route dédiée ne se justifierait que si la limite de corps d'une Server Action s'avérait bloquante en pratique |

Contrat de `POST /api/contacts` (stable, à documenter dans le code) :
- Méthode vérifiée (405 pour les autres). Corps JSON validé par Zod : `email` (obligatoire, normalisé), `firstName`, `lastName`, `phone`, `type?`, `sourceId?`, `pipelineStageId?`, `consentAt?`, `consentSource?`.
- Même service que `createContact` ; le `workspaceId` vient de la session, jamais du corps.
- **Upsert** : email inconnu → création (+ Activité `contact_created`), réponse `201` ; email existant → le contact **n'est pas écrasé** : seuls les champs actuellement vides (`null`) sont complétés, les champs renseignés sont conservés, réponse `200`. Dans les deux cas : `{ success: true, data: { id, created: boolean } }`. Cette sémantique d'enrichissement est une proposition à valider (points ouverts).
- Erreurs : `400` validation, `401` non authentifié, `403` rôle insuffisant, `429` limite de débit, `500` générique.
- **Authentification des appelants externes (Phase 2 : quiz, n8n) : non définie en Phase 1.** Seule la session interne (cookie BetterAuth) est acceptée. Le mécanisme pour un appelant serveur-à-serveur est un point ouvert à trancher avant la Phase 2.

## 7. Pages Next.js nécessaires

URLs en français ; dossiers sous `src/app/(dashboard)/` :

- `contacts/page.tsx` → `/contacts` — Liste
- `contacts/[id]/page.tsx` → `/contacts/[id]` — Fiche contact
- `contacts/import/page.tsx` → `/contacts/import` — assistant d'import CSV
- `parcours/page.tsx` → `/parcours` — Parcours commercial (Kanban)
- `parametres/etapes/page.tsx` → `/parametres/etapes` — configuration des Étapes
- `parametres/etiquettes/page.tsx` → `/parametres/etiquettes` — gestion des Étiquettes

Pages et layouts en Server Components pour la lecture ; composants clients pour le Kanban, l'import et les éditions en ligne. Le proxy (ex-middleware, Next.js 16) protège tout le dashboard (utilisateur non connecté redirigé). Suppression d'un contact : `DeleteConfirmationDialog` (jamais de `confirm()` natif).

## 8. Critères de fin de phase (Definition of Done)

- [ ] Schéma Drizzle appliqué par des migrations `drizzle-kit` (via `/migrate-db`), avec script de rollback manuel présent dans `drizzle/rollbacks/`
- [ ] `workspaceId` appliqué dans toutes les requêtes (revue QA) et **test d'isolation inter-workspace vert**
- [ ] Clés étrangères composites et contraintes (`CHECK` email normalisé, unicités par workspace) vérifiées par des tests
- [ ] Un utilisateur peut se connecter et obtient un workspace avec 5 étapes et 3 étiquettes par défaut
- [ ] Les ~5000 contacts email existants sont importés et rattachés au workspace de Medo, rapport final cohérent (créés / doublons / erreurs)
- [ ] Un contact peut être créé, retrouvé par recherche, modifié, étiqueté, filtré par étiquette et par étape, déplacé dans le parcours commercial et supprimé depuis l'interface
- [ ] Le glisser-déposer met à jour l'étape **et** génère une Activité visible dans le fil
- [ ] Impossible de créer deux contacts avec le même email dans un même workspace ; impossible de supprimer une étape portant des contacts
- [ ] La fiche affiche l'historique d'Activités (création, changement d'étape, notes)
- [ ] `POST /api/contacts` est stable, testé et documenté pour la Phase 2
- [ ] Toute l'interface est en français avec le vocabulaire du PRD §2
- [ ] Les critères d'acceptation du PRD Phase 1 §6 sont validés par Medo avec ses vrais contacts

## 9. Ce que cette phase NE fait PAS (volontairement reporté)

- Lead scoring automatique (le Score reste une saisie manuelle)
- Séquences email automatisées (Phase 3) et gestion de la désinscription
- Fusion de fiches en double
- Corbeille / restauration après suppression
- Vue analytique / reporting du pipeline
- Notifications ou rappels automatiques
- Authentification des appelants externes de `POST /api/contacts` (Phase 2)
- Activation du RLS PostgreSQL (planifié en §4.2, après validation du pooling)
- Gestion des membres et des invitations dans l'interface (fournie par le plugin ; écrans non prévus au backlog Phase 1)

## Écarts avec la spec d'origine

1. Supabase (Auth, RLS, `auth.users`, `auth.uid()`) remplacé par BetterAuth + Drizzle + PostgreSQL (ADR 001) ; modèle de données exprimé en Drizzle, plus en SQL.
2. `workspaces` et `workspace_members` ne sont plus définis : fournis par le plugin *organization* de BetterAuth (organization, member, invitation) ; `workspace_id` référence `organization.id`.
3. Champ `plan` du workspace abandonné (non utilisé, produit non revendu à ce stade).
4. Rôles `admin`, `editeur`, `lecture_seule` devenus `admin`, `editor`, `viewer`, déclarés via le contrôle d'accès du plugin.
5. Identifiants en anglais (tables et colonnes snake_case, camelCase en TypeScript) ; `nom`, `prenom`, `telephone`, `ordre`, `couleur`, `notes_libres` deviennent `name`/`last_name`, `first_name`, `phone`, `position`, `color`, `notes`.
6. Valeurs énumérées en anglais : `type` de contact `prospect`, `client`, `student` (au lieu de `eleve`) ; types d'origine en anglais (`manual_import` au lieu de `import_manuel`, etc.).
7. `consentement_rgpd` (booléen) remplacé par `consent_at` (timestamptz nullable) et `consent_source` (text nullable) pour tracer le consentement (PRD central §8) ; contact importé = consentement inconnu (`null`).
8. `workspace_id` ajouté à `contact_tags` et `interactions` (l'original l'omettait ; règle PRD central §8 sans exception).
9. Clés étrangères composites `(workspace_id, id)` avec unicités `(workspace_id, id)` sur les tables parentes, pour interdire toute liaison inter-workspace (l'original ne l'empêchait pas).
10. Règles `on delete` explicites : `restrict` pour l'étape et l'origine, `cascade` pour les interactions et liaisons d'un contact, suppression d'étiquette = suppression des liaisons seulement (l'original laissait le défaut).
11. Emails normalisés (lower + trim par Zod dans le service) avec contrainte `CHECK email = lower(btrim(email))` en filet de sécurité ; unicité `(workspace_id, email)` conservée.
12. Unicité par workspace du nom des étapes, étiquettes et origines (absente de l'original).
13. `interactions` : `description` devient `content` ; `metadata jsonb` conservé ; liste de `type` en anglais et fermée par CHECK (`contact_created`, `stage_changed`, `note` en Phase 1 ; `email_sent`, `appointment_booked`, `purchase`, `quiz_completed`, `call` réservés) ; `created_by` référence la table `user` de BetterAuth, nullable, `on delete set null`.
14. `updated_at` géré par `$onUpdate` de Drizzle (l'original n'avait aucun mécanisme de mise à jour automatique).
15. Index revus : ajout de `(workspace_id, pipeline_stage_id)`, `(workspace_id, created_at desc)`, `(workspace_id, type)`, `(workspace_id, source_id)`, `(workspace_id, last_name, first_name)`, `(workspace_id, tag_id, contact_id)` ; suppression de l'index redondant `contacts(workspace_id)` (couvert par les index composites) ; `contacts(workspace_id, email)` désormais unique par contrainte.
16. Section sécurité réécrite : le RLS Supabase est remplacé par un filtre `workspaceId` applicatif obligatoire dès l'épic 1.6 + test d'isolation, puis RLS PostgreSQL planifié (politiques Drizzle, `withWorkspace()`, rôle non-superuser) sans être implémenté (ADR 001).
17. API : routes REST (`PATCH /api/contacts/[id]`, `GET /api/contacts`, `/api/pipeline-stages`, `/api/tags`, `/api/contacts/[id]/interactions`, `/api/contacts/import`) remplacées par des Server Actions par domaine (`api-conventions.md`) ; seule `POST /api/contacts` subsiste comme route HTTP (contrat d'upsert).
18. Import : traitement serveur d'un CSV uploadé remplacé par parsing client + lots de ~500 lignes en Server Actions (limite de 1 Mo, barre de progression), `onConflictDoNothing` en transaction, rapport cumulé ; création d'une ligne `sources` `manual_import` datée par import (PRD §3.2).
19. URLs en français : `/contacts/pipeline` devient `/parcours`, `/settings/pipeline` devient `/parametres/etapes`, `/settings/tags` devient `/parametres/etiquettes`.
20. Critère « RLS actives sur Supabase » remplacé par : filtre `workspaceId` partout + test d'isolation vert + migrations Drizzle appliquées avec rollback manuel présent.
21. Version de framework : l'original visait Next.js 14 ; la version est désormais Next.js 16 (ADR 002, template Studio Admin).
22. Ajout de l'épic 1.6 au périmètre technique : provisionnement automatique du workspace, des 5 étapes et des 3 étiquettes (PRD §3.1), absent de l'original.
23. Ajout du Score à la fiche contact (PRD Phase 1 §3.6, modifié le 22/10/2026 — voir `docs/JOURNAL.md`).
24. Origine par défaut `manual_entry` (« Saisie manuelle ») pour les créations manuelles, provisionnée avec le workspace.

## Décisions validées (22/10/2026)

1. **Activités** : suivre le PRD Phase 1 §3.6 (3 types : création, changement d'étape, note). Le changement de type et l'ajout ou le retrait d'étiquette ne créent **pas** d'Activité en Phase 1. Écart avec le PRD central §8 consigné au journal ; de nouveaux types s'ajouteront plus tard par migration du CHECK sur `interactions.type`.
2. **Permissions** : `viewer` lecture seule ; `editor` lecture + écriture courante (contacts, liaison d'étiquettes, notes, import) ; `admin` tout, dont la suppression de contacts, la configuration des étapes et du catalogue d'étiquettes (§4.1 et §6).
3. **Score** : affiché et modifiable sur la fiche contact ; absent de la Liste et du Kanban.
4. **Origine et étape par défaut** : contact créé à la main → origine « Saisie manuelle » (`manual_entry`) ; contacts importés → première étape du parcours ; aucune étape dans le workspace → création et import refusés avec un message explicite (`NO_STAGE`).
5. **Import** : une Activité `contact_created` par contact importé, insérée par lot dans la même transaction.

## Points ouverts

1. **Authentification de `POST /api/contacts` pour les appelants externes** (quiz, n8n, Phase 2) : clé d'API par workspace, jeton signé, ou autre ; non défini en Phase 1 (session interne uniquement).
2. **Consentement** : valeur de `consent_at`/`consent_source` pour une création manuelle (case à cocher ? `null` ?) ; **désinscription** (PRD central §8) : aucun champ prévu en Phase 1, à arbitrer avant la Phase 3 (ex. `unsubscribed_at`).
3. **Sémantique de l'upsert** de `POST /api/contacts` quand l'email existe déjà : enrichissement des champs vides (proposé, non validé) ou autre règle ; le type d'un contact existant peut-il être rétrogradé ?
4. **Unicité insensible à la casse des noms** d'étapes, étiquettes et origines : vérification applicative (proposé) ou index unique sur `lower(name)`.
5. **Rôles BetterAuth** : valider la configuration du contrôle d'accès (rôle du créateur = `admin`, rôles `editor` et `viewer` personnalisés) et la génération d'UUID, lors de `/setup-auth`.
6. **Hébergeur Postgres de production** (ADR 001, point 3) : conditionne l'activation du RLS (compatibilité du pooling).
7. **Recherche** : `ILIKE` suffisant pour 5000 contacts ; faut-il prévoir `pg_trgm` dès maintenant ?
8. **Fuseau horaire** du nom d'import et des dates affichées (fuseau du workspace ou du navigateur).

Issus du plan de tests (`docs/phases/phase-1-plan-de-tests.md` §9) — recommandations **non validées** :

9. **Import interrompu** : conserver les lots déjà traités (cohérent avec §5.1, l'import étant rejouable sans doublon).
10. **Action groupée contenant un identifiant d'un autre workspace** : refus de toute l'action (plutôt que traitement partiel).
11. **Suppression de la dernière étape** : interdite.
12. **Filtre par date de création** : absent du backlog alors que l'exemple de fin d'épic 1.4 (« importés il y a moins d'un mois ») en a besoin ; l'ajouter à la Liste.
13. Les autres questions du plan de tests (seuils de performance, limite d'export, encodage Windows-1252, en-tête de l'export Systeme.io) restent à poser à Medo.
