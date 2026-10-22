# Code Style

## Nommage
- Fichiers composants React : `PascalCase.tsx` (ex: `ContactCard.tsx`)
- Fichiers utilitaires / logique : `kebab-case.ts` (ex: `format-currency.ts`)
- Server Actions : verbe + entité, ex: `createContact`, `getUserById`, `deleteWorkspaceMember`
- Types/Interfaces : `PascalCase`, jamais de préfixe `I` (ex: `Contact`, pas `IContact`)
- Booléens : préfixe `is/has/can/should` (ex: `isLoading`, `hasAccess`)

## Structure des dossiers
```
src/
  app/
    (auth)/               # groupe : login, register
    (dashboard)/          # groupe : pages protégées
      dashboard/          # page principale avec stat cards
      [domaine]/          # pages par domaine (contacts, parcours, etiquettes…)
      layout.tsx          # layout avec sidebar + header
  server/
    actions/              # Server Actions par domaine (contacts.ts, pipeline-stages.ts)
    services/             # logique métier réutilisable
  db/
    schema/               # schéma Drizzle, un fichier par domaine (validé par l'agent architect)
    seed.ts
  lib/
    db.ts                 # client Drizzle singleton (voir skill drizzle-patterns)
    auth.ts               # config BetterAuth (+ plugin organization = workspace)
    auth-client.ts        # client BetterAuth (côté navigateur)
    stripe.ts             # client Stripe (Phase 6)
    fonts.ts              # polices du design system via next/font (voir docs/design/)
  components/
    ui/                   # composants shadcn/ui
    app-sidebar.tsx       # sidebar principale
    nav-main.tsx          # menu collapsible par groupe
    nav-user.tsx          # footer sidebar avec dropdown utilisateur
    site-header.tsx       # SidebarTrigger + SearchTrigger + ModeToggle
    site-footer.tsx
    dynamic-breadcrumbs.tsx
    command-search.tsx    # palette ⌘K
    mode-toggle.tsx
    delete-confirmation-dialog.tsx
    theme-provider.tsx
    [domain]/             # composants métier groupés par domaine
  contexts/               # React contexts (sidebar-context, theme-context…)
  hooks/                  # hooks custom (use-*-store, use-permissions, use-mobile…)
```

## Imports
- Toujours des imports absolus via `@/` (jamais `../../../`)
- Ordre : externes → internes (`@/lib`) → relatifs → types

## Thème et styles
- **Tailwind v4** : couleurs définies comme variables CSS oklch dans `globals.css`
- Pas de couleurs hardcodées dans `tailwind.config.ts` — tout passe par les variables CSS
- Dark mode : classe `.dark` sur `<html>`, géré par le store de préférences du template Studio Admin (Zustand + script de démarrage `ThemeBootScript`, ADR 002) ; `next-themes` n'est pas utilisé
- Animations : `tw-animate-css`
- `cursor-pointer` systématiquement ajouté aux éléments cliquables

## State management
- **Zustand** pour les données globales partagées entre pages (pas de prop drilling)
- Stores dans `src/hooks/use-[domaine]-store.ts`
- Initialisation des stores dans le layout dashboard via `useEffect` → `fetch*()`

## Formulaires
- **Login / Register** : `useActionState(serverAction, undefined)` — React 19, pas react-hook-form
- **Formulaires CRUD complexes** : `react-hook-form` + `@hookform/resolvers/zod`
- Toujours valider avec Zod côté client (feedback immédiat) ET côté serveur (sécurité)

## Règles strictes
- Pas de `any` — utiliser `unknown` + narrowing, ou générer le type correct
- Pas de logique métier dans les composants — tout passe par `server/services/`
- Un composant = un fichier = une responsabilité
- Code propre à une page : co-localisé dans le dossier `_components/` de sa route (convention du template) ; déplacé dans `src/components/[domaine]/` seulement quand une autre page le réutilise
- Lint et format : **Biome** (`npm run check`, `npm run check:fix`) — ni ESLint ni Prettier ; la configuration est celle de `biome.json`
- `<html lang="fr">` et aucune chaîne visible en anglais (libellés, métadonnées, données d'exemple)
- Personnaliser les composants shadcn là où ils sont utilisés ; ne modifier `src/components/ui/` que via la CLI shadcn.
  Seule exception admise : traduire un texte visible resté en anglais (ex. « Close » devenu « Fermer » dans `ui/dialog.tsx`)
- Pas de couleur arbitraire dans un composant (jetons du thème uniquement). Seule exception : la couleur d'une pastille
  d'Étape ou d'Étiquette, qui est une donnée saisie par l'utilisateur et stockée en base (hexadécimal validé par un CHECK) ;
  elle s'applique via `color-dot.tsx`, jamais en dur ailleurs
- Commentaires en français ou anglais au choix, mais cohérents dans tout le fichier
- Jamais de `confirm()` natif — utiliser `DeleteConfirmationDialog` (AlertDialog shadcn)
- Tables de données : toujours via TanStack Table v9 (`@tanstack/react-table`, version du template) ; partir des tables existantes du template (users, roles, CRM)
