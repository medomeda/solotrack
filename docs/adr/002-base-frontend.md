# ADR 002 — Base frontend du projet

**Statut** : Acceptée (validée par le propriétaire du projet le 2026-10-22)
**Date** : 2026-10-22
**Complète** : ADR 001 (authentification et données), qu'il ne remplace pas.

## Contexte

Le template Claude Code du projet décrit une stack frontend générique (Next.js « 15+ », shadcn/ui, ESLint + Prettier)
sans interface prête à l'emploi. Le CRM pour coachs de BLM Consulting a besoin d'un shell de dashboard complet
(sidebar, en-tête, thèmes clair/sombre, tableaux, Kanban, écrans d'authentification) : le construire de zéro représente
un travail important, sans valeur propre pour le produit.

L'auteur arhamkhnz publie un template « Studio Admin » sous licence MIT, décliné en plusieurs variantes.
Sa version Next.js classique (Radix) a été examinée en lecture seule. Faits relevés dans ses fichiers
(`package.json`, `components.json`, `next.config.mjs`, `biome.json`, `README.md`, `LICENSE`, `src/proxy.disabled.ts`) :

- Next.js `^16.4.2`, React `^19.3.1`, Tailwind CSS v4, TypeScript ; le README annonce Next.js 16 et le React Compiler
  (`reactCompiler: true` dans `next.config.mjs`)
- shadcn style `radix-nova` (`components.json`), icônes `lucide`, alias `@/components`, `@/lib/utils`, `@/hooks`
- Biome `^2.6.2` (lint + format), Husky + lint-staged ; aucun ESLint ni Prettier
- Zustand, React Hook Form + `@hookform/resolvers`, Zod 4, `@tanstack/react-table` `^9.3.1`,
  `@dnd-kit/react` `^0.5.1`, Recharts, Sonner, cmdk, date-fns
- Licence MIT, « Copyright (c) 2024 Mohammed Arham Khan »
- Le fichier `src/proxy.disabled.ts` exporte une fonction `proxy(req)` avec un `config.matcher` ; son en-tête indique
  de le renommer en `proxy.ts` pour l'activer
- Le template n'a **aucun** script `type-check` ni de tests (pas de Vitest ni de Playwright dans `package.json`)

Non vérifié : le comportement runtime (le template n'a pas été installé ni lancé), la compatibilité de chaque
dépendance avec le reste de la stack du projet, et le contenu détaillé de chaque écran.

## Décision

| Brique | Choix |
|---|---|
| Base frontend | Template **Studio Admin** (arhamkhnz), **version Next.js classique (Radix)**, copié puis élagué dans le projet (pas de `create-next-app` depuis zéro) |
| Licence | MIT : conserver la mention de l'auteur (fichier `LICENSE` ou notice équivalente) |
| Framework | **Next.js 16** (exigé par le template ; les docs du projet disaient « 15+ »), React 19, Tailwind CSS v4 |
| Composants | shadcn, style **`radix-nova`** (Radix UI) |
| Lint + format | **Biome** à la place d'ESLint + Prettier |
| Thème | Store de préférences du template (Zustand + script de démarrage) ; `next-themes` n'est pas utilisé |
| Tableaux | `@tanstack/react-table` **v9** (version du template) |
| Glisser-déposer (Kanban) | `@dnd-kit/react` (version du template) |
| Scripts à ajouter | `type-check` (`tsc --noEmit`), `format:check`, scripts de tests Vitest et Playwright |

Point technique : en Next.js 16, `middleware.ts` devient `proxy.ts`. Le template le confirme par sa fonction `proxy`
exportée dans `proxy.disabled.ts`. Le détail exact (runtime, signature, matcher, interaction avec BetterAuth)
est **à confirmer dans la documentation de la version installée** avant d'écrire la protection des routes.

Interface en français : `lang="fr"` (le template a `lang="en"` dans `src/app/layout.tsx`) et textes 100 % français.

## Conséquences

**Positives**
- Shell de dashboard, thèmes, tableaux, Kanban et écrans d'authentification disponibles dès le départ : gain de temps net
  sur les épics d'interface
- Conventions déjà alignées avec le projet : shadcn/ui, Tailwind v4, Zustand, React Hook Form + Zod, alias `@/`
- Biome remplace deux outils par un seul, plus rapide ; sa configuration (tri des classes Tailwind, règles d'imports,
  `noFloatingPromises`) est déjà écrite
- Licence MIT : réutilisation et revente possibles, sous réserve de conserver la mention de l'auteur

**Compromis**
- Dépendance à un template tiers : les mises à jour amont ne se fusionnent pas automatiquement (code copié, pas installé)
- Next.js 16 et plusieurs versions très récentes (Tailwind 4.x, React Compiler, TanStack Table v9, Zod 4) :
  risque de rupture avec les règles et exemples du projet, qui visent des versions plus anciennes
- Le template contient un composant **Base UI** (`src/components/ui/combobox.tsx`, dépendance `@base-ui/react`) au milieu
  de composants Radix : point de vigilance (API et accessibilité différentes), à surveiller sans que ce soit bloquant
- Le template n'a ni tests ni `type-check` : à ajouter nous-mêmes
- Un volume important de code de démonstration est livré avec le template : il faut l'élaguer sans casser le shell

## Adaptation des règles du projet (effectuée le 2026-10-22)

- `middleware` → `proxy` (`CLAUDE.md`, `security.md`, `testing.md`, `/setup-auth`, agent `backend`) ; mention de Next.js 16
  à la place de « 15+ »
- `code-style.md` : TanStack Table **v8 → v9** ; `ThemeProvider` maison → store de préférences du template ; arborescence alignée sur celle
  du template élagué
- Spécification technique : `@dnd-kit/core` → `@dnd-kit/react`
- Biome à la place d'ESLint + Prettier : `.claude/hooks/pre-commit.sh`, `settings.json`, `CLAUDE.md` §7, règles de style ;
  ajout des scripts `type-check`, `format:check` et des scripts de tests (Vitest, Playwright)
- `lang="fr"` et interface 100 % française (aucun texte anglais conservé du template)
- Agent `frontend` : il référence un autre template, à faire pointer vers cette base

## Ce qu'on garde et ce qu'on élague

- **Gardés** : shell du dashboard (sidebar, en-tête, layouts), composants `ui` (shadcn `radix-nova`), système de thèmes,
  composants de tableaux (TanStack Table), Kanban (`@dnd-kit/react`), écrans d'authentification
- **Retirés** : écrans de démonstration non pertinents pour un CRM de coachs (par exemple mail, chat et dashboards
  génériques, selon l'inventaire)
- L'inventaire détaillé, fichier par fichier, est dans `docs/design/plan-portage-template.md` (non dupliqué ici)

## Décisions complémentaires (2026-10-22)

Le détail et les autres décisions de portage (D1 à D10) sont dans `docs/design/plan-portage-template.md` §8.

1. **Paquet `cn`** (importé dans 99 fichiers, origine inconnue) : remplacé par un `cn` local fait de `clsx` et `tailwind-merge`. `@shadcn/react` n'est utilisé que par deux composants à supprimer
2. **Husky + lint-staged** : conservés, comme unique hook git actif ; `.claude/hooks/pre-commit.sh` reste le contrôle complet à la demande
3. **Règle « ne pas modifier `src/components/ui/` »** : reprise sous la forme « modifié seulement par la CLI shadcn », après le remplacement mécanique de `cn`
4. **Éléments à retirer du template** : Google Tag, `vercel.json`, `robots.txt` d'origine, écrans et données de démonstration

## Points ouverts

1. **Versions et dépendances** : à vérifier avec `dependency-guard` avant toute installation ; les versions en `^` sont à épingler
2. **Compatibilité de BetterAuth avec Next.js 16** (notamment `proxy.ts`) : à vérifier lors de `/setup-auth`
3. **Accessibilité du Kanban** : le template n'a pas d'alternative clavier ; à concevoir et à tester en Phase 1

## Alternatives écartées

- **Version TanStack Start du même template** : changerait tout le modèle (Server Actions, middleware/proxy) ;
  il faudrait un ADR dédié
- **Version Base UI** : écarte Radix, qui est la base la plus répandue de l'écosystème shadcn
- **Version React Aria** : écosystème et conventions shadcn moins répandus
- **Repartir de `create-next-app`** : plus de travail pour un résultat équivalent
