# Phase 1 — CRM (fondation) — Spécification technique

> **Archive (2026-10-22)** : version d'origine de la spec technique de la Phase 1, écrite pour Supabase / Next.js 14. Conservée pour traçabilité. **Version de référence : `docs/phases/phase-1-spec-technique.md`** (adaptée à l'ADR 001). Les écarts sont consignés dans `docs/JOURNAL.md`.

**Projet :** Plateforme de gestion tout-en-un pour coachs, formateurs et entrepreneurs en ligne
**Stack :** Next.js 14 (App Router), Supabase (PostgreSQL + Auth + RLS), Tailwind CSS, shadcn/ui
**Statut :** Phase 1 sur 7 — fondation obligatoire avant toute autre phase

---

## 1. Objectif de la phase

Créer le **réceptacle central de données** que toutes les phases suivantes (Lead Magnet Manager, email marketing, prise de RDV, réseaux sociaux, formations, blog) viendront alimenter ou consulter. À la fin de cette phase, on doit pouvoir :

- Créer, consulter, modifier et segmenter des contacts (prospects, clients, élèves)
- Visualiser un pipeline commercial en mode Kanban
- Importer les ~5000 contacts email existants (actuellement non segmentés)
- Historiser toute interaction avec un contact

## 2. Décision d'architecture critique : multi-tenant dès le départ

Le produit final sera vendu à d'autres coachs et solopreneurs. Si le CRM est construit comme une base à tenant unique (une seule instance = un seul coach), la migration vers le multi-tenant plus tard nécessite de réécrire le schéma, les policies de sécurité, et de migrer des données réelles — un risque bien plus élevé que de le prévoir maintenant.

**Principe retenu :** chaque table métier porte une colonne `workspace_id`. Aujourd'hui, un seul `workspace` existe (celui de Medo). Demain, chaque client payant de la plateforme obtient son propre `workspace`, sans changement de structure.

## 3. Modèle de données (PostgreSQL / Supabase)

```sql
-- Table racine du multi-tenant
create table workspaces (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  plan text not null default 'solo', -- solo, team, agency (usage futur productisation)
  created_at timestamptz not null default now()
);

-- Liaison utilisateurs Supabase Auth <-> workspace (pour équipe de 2-3 personnes)
create table workspace_members (
  workspace_id uuid references workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'admin', -- admin, editeur, lecture_seule
  primary key (workspace_id, user_id)
);

-- Sources d'acquisition (alimentées par les phases futures)
create table sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  nom text not null,             -- ex: "Quiz Talent Impact", "Webinaire Sept 2026"
  type text not null,            -- quiz, formulaire, webinaire, challenge, rdv, import_manuel, reseau_social
  created_at timestamptz not null default now()
);

-- Étapes du pipeline commercial, personnalisables par workspace
create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  nom text not null,             -- ex: "Nouveau lead", "Qualifié", "RDV pris", "Client", "Élève actif"
  ordre integer not null,
  couleur text default '#888888',
  created_at timestamptz not null default now()
);

-- Tags de segmentation libres
create table tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  nom text not null,
  couleur text default '#888888'
);

-- Table centrale : le contact
create table contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  prenom text,
  nom text,
  email text not null,
  telephone text,
  type text not null default 'prospect',  -- prospect, client, eleve
  source_id uuid references sources(id),
  pipeline_stage_id uuid references pipeline_stages(id),
  lead_score integer default 0,
  consentement_rgpd boolean default false,
  notes_libres text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, email)
);

-- Liaison many-to-many contacts <-> tags
create table contact_tags (
  contact_id uuid references contacts(id) on delete cascade,
  tag_id uuid references tags(id) on delete cascade,
  primary key (contact_id, tag_id)
);

-- Historique de toute interaction (le fil d'activité de la fiche contact)
create table interactions (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete cascade,
  type text not null,   -- note, email_envoye, rdv_pris, achat, quiz_complete, appel, changement_etape
  description text,
  metadata jsonb,        -- ex: {"quiz_id": "...", "profil": "Bâtisseuse"} pour rester extensible
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- Index utiles dès le départ
create index idx_contacts_workspace on contacts(workspace_id);
create index idx_contacts_email on contacts(workspace_id, email);
create index idx_contacts_stage on contacts(pipeline_stage_id);
create index idx_interactions_contact on interactions(contact_id, created_at desc);
```

### Pourquoi `metadata jsonb` sur `interactions`
Chaque phase future produira des types d'événements différents (quiz complété avec un profil spécifique, RDV avec durée et statut, achat avec montant). Plutôt que de multiplier les colonnes nullables, un champ `jsonb` typé par convention (`type` + `metadata`) permet à chaque module de brancher son propre format sans modifier le schéma central.

## 4. Sécurité — Row Level Security (RLS)

Chaque table métier doit être verrouillée par `workspace_id`, pour qu'un utilisateur ne puisse jamais lire ou écrire les données d'un autre workspace — essentiel dès maintenant en vue de la productisation.

```sql
alter table contacts enable row level security;

create policy "Lecture contacts de son workspace"
on contacts for select
using (
  workspace_id in (
    select workspace_id from workspace_members where user_id = auth.uid()
  )
);

create policy "Ecriture contacts de son workspace"
on contacts for insert
with check (
  workspace_id in (
    select workspace_id from workspace_members where user_id = auth.uid()
  )
);

-- Répéter le même schéma de policy pour : sources, tags, pipeline_stages, interactions, contact_tags
```

## 5. Fonctionnalités du module (interface)

| Fonctionnalité | Description | Priorité |
|---|---|---|
| Vue liste des contacts | Table filtrable (type, source, tag, étape), recherche par nom/email, tri | Essentielle |
| Vue Kanban pipeline | Colonnes = étapes du pipeline, drag & drop pour changer l'étape d'un contact | Essentielle |
| Fiche contact détaillée | Coordonnées, tags, étape actuelle, fil d'activité (interactions), notes libres | Essentielle |
| Import CSV | Pour absorber les ~5000 contacts email existants avec mapping de colonnes | Essentielle (dette actuelle) |
| Création manuelle | Formulaire simple d'ajout de contact | Essentielle |
| Export CSV | Extraction filtrée des contacts | Secondaire |
| Fusion de doublons | Détection par email, fusion manuelle | Secondaire (peut attendre Phase 2+) |

## 6. Routes API / Server Actions nécessaires

- `POST /api/contacts` — créer un contact (utilisée en interne, et plus tard par le Lead Magnet Manager)
- `PATCH /api/contacts/[id]` — mettre à jour un contact (ex: changement d'étape pipeline)
- `GET /api/contacts` — liste paginée avec filtres (query params : type, tag, source, stage)
- `POST /api/contacts/[id]/interactions` — ajouter une interaction à l'historique
- `POST /api/contacts/import` — traitement d'un CSV uploadé (parsing + upsert par email)
- `GET/POST /api/pipeline-stages` et `GET/POST /api/tags` — gestion de la configuration du workspace

> **Point de contrat pour les phases suivantes :** le endpoint `POST /api/contacts` (avec upsert par email) devient le point d'entrée unique que le Lead Magnet Manager (Phase 2), le module RDV (Phase 4) et Formations (Phase 6) utiliseront pour créer ou enrichir un contact. Le concevoir proprement maintenant évite de le refaire à chaque nouvelle phase.

## 7. Pages Next.js nécessaires

- `/app/(dashboard)/contacts/page.tsx` — vue liste
- `/app/(dashboard)/contacts/pipeline/page.tsx` — vue Kanban
- `/app/(dashboard)/contacts/[id]/page.tsx` — fiche contact détaillée
- `/app/(dashboard)/contacts/import/page.tsx` — assistant d'import CSV
- `/app/(dashboard)/settings/pipeline/page.tsx` — configuration des étapes du pipeline
- `/app/(dashboard)/settings/tags/page.tsx` — gestion des tags

## 8. Critères de fin de phase (Definition of Done)

- [ ] Schéma de base de données déployé sur Supabase avec RLS actives et testées
- [ ] Les 5000 contacts email existants sont importés et rattachés au workspace de Medo
- [ ] Un contact peut être créé, modifié, tagué, déplacé dans le pipeline depuis l'interface
- [ ] La fiche contact affiche un historique d'interactions fonctionnel (même vide au départ)
- [ ] Le endpoint `POST /api/contacts` est stable et documenté pour être réutilisé en Phase 2

## 9. Ce que cette phase NE fait PAS (volontairement reporté)

- Lead scoring automatique avancé (dépend de données comportementales pas encore captées)
- Séquences email automatisées (Phase 3)
- Vue analytique / reporting du pipeline (peut attendre que le volume de données soit significatif)

---

*Document produit pour servir de base à l'implémentation (équipe ou agent de code). Prochaine étape : Phase 2 — Lead Magnet Manager, migration du quiz existant vers l'écriture directe dans `contacts` via le endpoint défini en section 6.*
