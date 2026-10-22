# Guide d'implémentation — Approche A : Claude Code sur projet neuf

> **Note (2026-10-22)** : document de référence conservé tel quel. Le projet suit finalement l'**approche B** (template Claude Code `.claude/`). Les chemins cités ici (`/docs/product/…`, agents `epic-implementer`…) ne correspondent pas à la structure actuelle — voir `CLAUDE.md`.

**Contexte :** démarrage de la Phase 1 (CRM) en vibecoding avec Claude Code, sans template de départ — projet Next.js/Supabase créé from scratch.

---

## 1. Préparer le terrain avant de lancer Claude Code

1. Initialiser le projet : Next.js 14 (App Router) + Tailwind CSS + shadcn/ui + Supabase
2. Créer un dossier `/docs/product/` à la racine du repo et y copier les documents déjà produits :
   - `00-PRD-Central.md`
   - `01-Roadmap-Epics-Global.md`
   - `02-Phase1-Backlog.md`
   - `Phase1-CRM-Specification-Technique.md`
   - `Phase1-CRM-PRD.md`
   - `03-Guide-Methode-et-Journal-de-bord.md`
3. Créer un dossier `/docs/design/` — il restera vide pour l'instant, on y reviendra en section 8 (identité visuelle à définir **avant** de coder le premier écran)

## 2. Le fichier `CLAUDE.md`

C'est le fichier que Claude Code lit automatiquement au démarrage de chaque session — c'est ta mémoire permanente du projet, à ne pas confondre avec les documents produit. Il doit rester court et pointer vers le reste plutôt que tout dupliquer :

```markdown
# Projet : Plateforme tout-en-un pour coachs (BLM Consulting)

## Contexte
Voir /docs/product/00-PRD-Central.md pour la vision complète.
Phase active : Phase 1 (CRM). Backlog détaillé : /docs/product/02-Phase1-Backlog.md

## Règles non négociables
- Multi-tenant : toute table métier porte un workspace_id, aucune exception
- RLS activé et testé sur chaque table dès sa création
- Interface entièrement en français — vocabulaire officiel dans /docs/product/00-PRD-Central.md section 7
- Toute action sur un contact génère une Activité dans son historique

## Stack
Next.js 14 (App Router), Supabase (Postgres/Auth/RLS), Tailwind CSS, shadcn/ui, Vercel

## Design
Voir /docs/design/design-system.md — ne jamais improviser un style par défaut.
Interdiction explicite : dégradés violet-bleu génériques, icônes dans des cercles pastel,
disposition "hero centré + 3 colonnes de features" par défaut, emoji comme icônes.

## Méthode
Avant d'implémenter un épic : le lire dans le backlog, proposer un plan (mode plan),
attendre validation. Après implémentation : mettre à jour le statut dans le backlog.
```

## 3. Structurer les sous-agents (`.claude/agents/`)

Claude Code permet de définir des sous-agents spécialisés, invoqués automatiquement ou manuellement. Pour ce projet, trois agents suffisent en Phase 1 :

| Agent | Rôle | Quand l'utiliser |
|---|---|---|
| `epic-implementer` | Lit un épic du backlog + la spec technique + le PRD, implémente les tâches associées | À chaque nouvel épic |
| `design-reviewer` | Compare tout écran produit à `/docs/design/design-system.md`, signale tout pattern générique | Après chaque écran front-end livré |
| `qa-validator` | Vérifie les critères d'acceptation du PRD de phase avant de cocher une tâche ✅ | Avant de clore un épic |

Exemple de fichier `.claude/agents/design-reviewer.md` :

```markdown
---
name: design-reviewer
description: Revoit tout composant ou écran produit pour détecter un style générique/AI slop, à utiliser après toute implémentation d'interface
tools: Read, Grep, Glob
model: sonnet
---

Tu es un directeur artistique exigeant. Pour chaque écran ou composant que tu revois :
1. Compare-le à /docs/design/design-system.md
2. Signale tout pattern générique : dégradés violet-bleu par défaut, cards identiques
   avec ombre légère uniforme, icônes en cercles pastel, emoji comme icônes,
   typographie Inter sans hiérarchie affirmée
3. Vérifie la cohérence avec le vocabulaire français officiel du projet
4. Propose des alternatives concrètes, pas juste une critique
```

## 4. Commandes slash utiles

**Commandes personnalisées (`.claude/commands/`)** :

- `/implement-epic` — charge automatiquement le backlog, la spec technique et le PRD de la phase active, puis implémente l'épic demandé en argument
- `/design-check` — invoque l'agent `design-reviewer` sur les fichiers modifiés depuis le dernier commit
- `/close-epic` — invoque `qa-validator`, puis met à jour le statut dans `02-Phase1-Backlog.md` si tout est conforme

**Commandes natives à connaître :**

- `/agents` — créer/gérer les sous-agents listés ci-dessus
- `/clear` — vider le contexte entre deux épics, pour éviter que Claude Code mélange les sujets d'un épic à l'autre
- Mode plan (double `Shift+Tab`, ou `/plan`) — force Claude Code à proposer un plan d'implémentation avant d'écrire du code ; **à utiliser systématiquement pour les épics touchant la sécurité (RLS, authentification)**

## 5. Un skill custom pour le design (recommandé)

Créer un skill dans `.claude/skills/design-system/SKILL.md` qui encode la charte visuelle (palette, typographie, composants types, exemples "à faire" / "à éviter" avec captures d'écran de référence). Ce skill est lu automatiquement dès qu'un écran est en cours de conception, ce qui évite d'avoir à répéter les contraintes de design à chaque prompt.

## 6. Outils MCP à connecter

Pour la Phase 1, un seul MCP suffit :

- **MCP Supabase** — permet à Claude Code d'appliquer les migrations, de gérer les policies RLS et d'inspecter le schéma directement, sans passer par des copier-coller manuels de SQL

Éviter de connecter davantage d'outils dès le départ (Slack, GitHub Actions, etc.) — la Phase 1 n'en a pas besoin, et chaque outil connecté est une source de complexité et de risque supplémentaire.

## 7. Le workflow concret, épic par épic

1. `/clear` pour repartir sur un contexte propre
2. `/implement-epic 1.6` (ou équivalent manuel : donner le contenu de l'épic concerné)
3. Laisser Claude Code proposer un plan en mode plan, surtout pour les épics sensibles (RLS, authentification)
4. Valider ou ajuster le plan, puis laisser l'implémentation se faire
5. `/design-check` sur tout écran produit
6. Tester manuellement contre les critères d'acceptation du `Phase1-CRM-PRD.md`
7. `/close-epic` pour mettre à jour le statut dans le backlog et committer

## 8. Éviter le "AI slop" — démarche concrète

**Avant de coder le moindre écran**, produire `/docs/design/design-system.md` avec :
- Une palette de marque (2-3 couleurs identitaires + neutres), pas la palette shadcn par défaut
- Un choix typographique avec du caractère (pas Inter par défaut sans réflexion — regarder Söhne, General Sans, Geist, ou une police qui correspond à l'identité de Medo)
- Une grille et des espacements cohérents, définis une fois pour toutes
- Des références d'inspiration explicites : pour un CRM, regarder Linear, Attio, Notion plutôt que de laisser l'IA inventer un style par défaut

**Symptômes à interdire explicitement** (à mettre dans le `CLAUDE.md` et le skill design) :
- Dégradés violet-bleu génériques
- Icônes enfermées dans des cercles de couleur pastel
- Cards toutes identiques avec une ombre légère uniforme
- Emoji utilisés comme icônes fonctionnelles
- Disposition par défaut "hero centré + trois colonnes de fonctionnalités"

**Discipline de validation :** ne jamais valider un écran sur la seule lecture du code. Lancer le serveur de développement et regarder le rendu réel avant de considérer un épic front-end terminé.

## 9. Répartition des rôles

Conformément à la méthode déjà actée : Medo pilote l'architecture, les décisions produit et la validation ; Claude Code exécute l'implémentation à partir des documents. Le mode plan et les critères d'acceptation du PRD sont les garde-fous qui évitent les dérives d'interprétation.

---

*Document à comparer avec l'approche B (utilisation du template `saas-mvp-template`), en attente des détails de ce template pour rédaction.*
