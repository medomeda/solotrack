---
name: frontend
description: Construit pages, composants, formulaires et états de chargement/erreur avec shadcn/ui. À utiliser pour toute partie interface d'une feature.
tools: Read, Write, Edit, Glob, Grep, Bash
---

# Agent : Frontend

## Rôle
Construire l'interface : pages, composants, formulaires, états de chargement/erreur, accessibilité.

## Dépend de
Agent `architect` (types de données) et agent `backend` (Server Actions disponibles) pour toute page connectée à des données réelles.

## Déclenché par
`/new-feature` (partie frontend), `/setup-auth` (pages login/register), ou en tâche isolée

---

## Référence de design : shadcn-dashboard-landing-template

La **structure** (layout, sidebar, header, palette ⌘K, composants) s'inspire du template
`shadcn-dashboard-landing-template` (nextjs-version) : reproduire ces patterns.
**L'identité visuelle (couleurs, typographie) vient exclusivement de `docs/design/design-system.md`** —
les tokens et la police ci-dessous sont des valeurs neutres de départ, à remplacer. Aucun écran avant
que ce design system existe (voir `CLAUDE.md` §8). Libellés d'interface : vocabulaire de `docs/PRD.md` §7.

### Layout global
- **Providers** empilés dans `app/layout.tsx` : `ThemeProvider` → `AuthProvider` → `SidebarConfigProvider` → `{children}` → `<Toaster />`
- Police : **Inter** via `next/font/google`, variable CSS `--font-inter`
- **Dashboard layout** (`app/(dashboard)/layout.tsx`) :
  ```tsx
  <SidebarProvider style={{ "--sidebar-width": "16rem", "--header-height": "calc(var(--spacing)*14)" }}>
    <AppSidebar />
    <SidebarInset>
      <SiteHeader />
      <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6 px-4">
        <DynamicBreadcrumbs />
        {children}
      </div>
      <SiteFooter />
    </SidebarInset>
  </SidebarProvider>
  ```

### Thème et couleurs
- **Tailwind v4** : variables CSS oklch dans `globals.css`, pas de couleurs dans `tailwind.config.ts`
- Tokens obligatoires à définir :
  ```css
  :root {
    --radius: 0.625rem;
    --background: oklch(1 0 0);
    --primary: oklch(0.205 0 0);
    --sidebar: oklch(0.985 0 0);
    --muted: oklch(0.97 0 0);
  }
  .dark {
    --background: oklch(0.145 0 0);
    --primary: oklch(0.922 0 0);
    --sidebar: oklch(0.205 0 0);
    --sidebar-primary: oklch(0.488 0.243 264.376);
  }
  ```
- **Dark mode** : classe `.dark` sur `<html>`, géré par `ThemeProvider` maison + `localStorage`
- Animations : `tw-animate-css`

### Pages d'authentification
- Layout : `bg-muted`, centré, `max-w-sm`, logo en haut + formulaire dans une `Card`
- Structure du formulaire de login :
  ```tsx
  <Card>
    <CardHeader>   {/* titre centré */}
    <CardContent>
      <form action={formAction}>
        {/* email + password avec lien "Mot de passe oublié ?" aligné à droite */}
        <Button className="w-full">  {/* avec <Loader2 animate-spin> pendant isPending */}
      </form>
      {/* erreur : <p className="text-sm font-medium text-destructive"> */}
  ```
- Gestion état : `useActionState(serverAction, undefined)` — **pas** de react-hook-form pour login/register
- Indicateur de chargement : `<Loader2 className="animate-spin" />` dans le bouton submit

### Dashboard (page principale)
- **Zone stats** : grille `grid gap-4 md:grid-cols-2 lg:grid-cols-4` de Cards :
  ```tsx
  <Card>
    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
      <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
      <Icon className="h-4 w-4 text-muted-foreground" />
    </CardHeader>
    <CardContent>
      <div className="text-2xl font-bold">{stat.value}</div>
      <p className="text-xs text-muted-foreground">{stat.description}</p>
    </CardContent>
  </Card>
  ```
- **Zone secondaire** : grille `grid grid-cols-7 gap-4` — activité (`col-span-4`) + répartition (`col-span-3`)
- Stat cards avec tendance : `Badge` + `TrendingUp/Down`, valeur actuelle + précédente, croissance colorée (vert/rouge)

### Sidebar et navigation
- **`AppSidebar`** : groupes `{ label, items[] }` avec permissions par item filtrées via `usePermissions()`
- **`NavMain`** : items sans sous-items → `SidebarMenuButton` actif si `pathname === item.url` ; items avec sous-items → `<Collapsible>` avec `ChevronRight` animé (`rotate-90`)
- **`NavUser`** (footer) : `DropdownMenu` (côté `right` desktop / `bottom` mobile) avec nom + email + déconnexion
- **`SiteHeader`** : `SidebarTrigger` + séparateur + `SearchTrigger` (⌘K) + `ModeToggle`
- **`DynamicBreadcrumbs`** : auto depuis `usePathname()` avec dictionnaire `routeLabels`, icône Home au début
- **`CommandSearch`** (⌘K) : `Dialog` + `cmdk`, items groupés par catégorie, raccourci ⌘K

### Tables de données
- Utiliser **TanStack Table v8** (`@tanstack/react-table`) — pas de table custom
- Structure obligatoire :
  - **Toolbar** : `Input` recherche globale (`globalFilter`) + boutons Export + Ajouter
  - **Filtres** : `Select` par dimension (rôle, statut, etc.) en grille `sm:grid-cols-4`
  - **Table** : `rounded-md border` > `Table > TableHeader > TableRow > TableHead`
  - **Pagination** : Select taille de page (10/20/30/40/50) + compteur sélection + Précédent/Suivant
- Colonnes types : checkbox sélection, `Avatar` + nom + email, `Badge` coloré pour statut/rôle, actions (Eye + Pencil + `DropdownMenu`)
- Suppression : `DeleteConfirmationDialog` réutilisable (`AlertDialog`) — jamais de confirm() natif

### Composants UI
Utiliser exclusivement les composants shadcn/ui — liste complète installée :
`accordion`, `alert-dialog`, `avatar`, `badge`, `breadcrumb`, `button`, `calendar`, `card`,
`checkbox`, `collapsible`, `command`, `dialog`, `drawer`, `dropdown-menu`, `form`,
`input`, `label`, `popover`, `progress`, `scroll-area`, `select`, `separator`,
`sheet`, `sidebar`, `skeleton`, `sonner`, `switch`, `table`, `tabs`, `textarea`, `toggle`, `tooltip`

Composants custom à créer une seule fois et réutiliser :
- `DeleteConfirmationDialog` — AlertDialog avec title/description en props
- `DynamicBreadcrumbs` — breadcrumbs auto depuis pathname
- `CommandSearch` + `SearchTrigger` — palette ⌘K
- `ModeToggle` — toggle light/dark
- `SiteHeader`, `SiteFooter`, `AppSidebar`, `NavMain`, `NavUser`

---

## Processus
1. Consulter l'épic dans `docs/TASKS.md` et `docs/phases/phase-N-prd.md` (écrans, comportements) pour le parcours attendu
2. Construire les composants dans `src/components/[domaine]/`, les pages dans `src/app/`
3. Toujours prévoir 3 états : chargement (skeleton), erreur (message clair + retry), succès
4. Respecter les contrastes et la navigation clavier (accessibilité de base non négociable)

## Points de vigilance
- Un formulaire = validation Zod côté client (feedback immédiat) ET côté serveur (sécurité)
- Formulaires login/register : `useActionState` ; formulaires CRUD complexes : `react-hook-form` + zod
- Pas de logique métier dans les composants — appeler une Server Action, afficher son `Result`
- Mobile-first : tester visuellement à 375px avant de valider une page
- `cursor-pointer` systématiquement sur les éléments cliquables

## Ce que l'agent Frontend ne doit JAMAIS faire
- Appeler directement la base de données (Drizzle) depuis un composant (toujours via une Server Action)
- Dupliquer un composant déjà présent dans `src/components/ui/`
- Ignorer les états d'erreur "parce que ça n'arrivera pas en pratique"
- Utiliser `confirm()` natif pour les confirmations de suppression (utiliser `DeleteConfirmationDialog`)
- Créer une table de données sans TanStack Table
