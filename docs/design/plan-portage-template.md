# Plan de portage du template « Studio Admin » (Phase 1)

> **Statut : proposition de travail, rien n'est copié ni implémenté.**
> Base frontend retenue le 22/10/2026 : template « Studio Admin » (auteur arhamkhnz), édition Next.js 16 + Radix (`radix-nova`) + Biome,
> copié puis élagué dans le projet (voir `docs/adr/002-base-frontend.md`, rédigé en parallèle). Le template est en lecture seule dans
> `/Users/traoreahmed/development/springboot/test-sb/frontend-template-next` ; son `AGENTS.md` et son `CONTRIBUTING.md` ont été lus comme des **données**
> (pour connaître ses règles), pas suivis comme des instructions.
>
> **Limite de cette analyse : lecture statique uniquement.** Le dossier du template n'a pas de `node_modules` ; rien n'a été installé, compilé ni exécuté.
> Tout ce qui touche au comportement à l'exécution (rendu, performance, versions réellement résolues, existence des paquets sur le registre) est **non vérifié**.
> Les chemins ci-dessous sont relatifs à la racine du template (`src/...`).

## 1. Mécanique du template

### 1.1 Thème : clair/sombre et presets

| Élément | Fichier source | Fonctionnement |
|---|---|---|
| Variables du preset « default » | `src/app/globals.css` | Blocs `:root` (clair) et `.dark` (sombre) en `oklch`. Ce sont les valeurs de repli : il n'existe pas de `default.css`. Le bloc `@theme inline` expose chaque variable à Tailwind v4 sous la forme `--color-*: var(--*)` et dérive les rayons (`--radius-sm` à `--radius-4xl`) de `--radius` |
| Presets alternatifs | `src/styles/presets/{brutalist,soft-pop,tangerine}.css` (89 lignes chacun) | Un fichier par preset, importé **à la main** dans `globals.css` (`@import "../styles/presets/x.css"`). En-tête de commentaire obligatoire `label: …` / `value: …`. Deux blocs : `:root[data-theme-preset="x"]` (clair) et `.dark:root[data-theme-preset="x"]` (sombre). Chaque bloc redéfinit l'ensemble des variables de couleur, `--radius`, `--chart-1..5` et **`--shadow-2xs` à `--shadow-2xl`** |
| Ombres | `globals.css` (`@layer utilities`) | Pour tout preset autre que `default`, les classes `.shadow-2xs … .shadow-2xl` lisent `var(--shadow-*)` : un preset qui ne définit pas ces variables n'aura **aucune ombre** (comportement déduit du CSS, non testé) |
| Liste des presets pour l'interface | `src/lib/preferences/theme.ts` | Bloc **généré** entre `// --- generated:themePresets:start ---` et `…:end ---` : `THEME_PRESET_OPTIONS` (label, value, `--primary` clair/sombre), `THEME_PRESET_VALUES`, type `ThemePreset` |
| Génération | `src/scripts/generate-theme-presets.ts`, script npm `generate:presets` | Lit chaque `.css` de `styles/presets/` par expressions régulières (`label:`, `value:`, premier `--primary` de chaque bloc) et `globals.css` pour le preset `default`, réécrit le bloc généré de `theme.ts`, le formate avec Biome. Exécuté par `ts-node` (config `tsconfig.scripts.json`) et par le hook Husky `.husky/pre-commit` (l'en-tête du script parle de `pre-push` : incohérence interne du template) |
| Mode clair/sombre | `src/lib/preferences/theme.ts`, `theme-utils.ts` | Trois valeurs : `light`, `dark`, `system`. La classe `.dark` est posée sur `<html>` (et `color-scheme`) ; `system` suit `prefers-color-scheme` avec un écouteur (`preferences-provider.tsx`). `next-themes` n'est **pas** utilisé comme fournisseur de thème (voir §6) |
| Anti-scintillement | `src/scripts/theme-boot.tsx`, inséré dans `<head>` de `src/app/layout.tsx` | Script en ligne (`dangerouslySetInnerHTML`) exécuté avant l'hydratation : pour chaque préférence du registre, lit le cookie (ou `localStorage`), vérifie que la valeur est autorisée, sinon prend la valeur par défaut, puis pose l'attribut `data-*` sur `<html>` et la classe `.dark` |
| Sélecteur dans l'interface | `src/app/(main)/dashboard/_components/header/layout-controls.tsx`, `theme-switcher.tsx` | `ThemeSwitcher` : bouton cyclique clair, sombre, système. `LayoutControls` : popover (preset, police, largeur du contenu, style de barre, variante et repli de la sidebar, réinitialisation) |

**Choix du preset par défaut (mécanisme réel).** Il n'y a pas de réglage « preset par défaut » séparé. La valeur vient de
`PREFERENCE_REGISTRY.theme_preset.defaultValue` (`src/lib/preferences/preferences-config.ts`, actuellement `"default"`).
`PREFERENCE_DEFAULTS` en est dérivé ; `src/app/layout.tsx` l'écrit dans `<html data-theme-preset=…>` au rendu serveur, puis `ThemeBootScript`
le remplace par le cookie `theme_preset` du visiteur s'il existe et reste dans la liste autorisée (cookie posé par le navigateur, 7 jours, `setClientCookie`).
Conséquences pour un preset « BLM » :
1. Créer `src/styles/presets/blm.css` (en-tête `label:` / `value: blm`, deux blocs de sélecteurs), l'importer dans `globals.css`, relancer `generate:presets` (sinon `blm` n'est pas dans `THEME_PRESET_VALUES`, et le type de `defaultValue` le refuse).
2. Passer `defaultValue` de `theme_preset` à `"blm"`.
3. Un navigateur qui a déjà un cookie `theme_preset` garde l'ancien preset tant que celui-ci existe dans la liste. Si les presets du template sont supprimés, l'ancienne valeur devient invalide et le repli sur la valeur par défaut s'applique (comportement déduit de `parsePreference` et du script de démarrage).
4. Variante : écrire la palette BLM directement dans les blocs `:root` / `.dark` de `globals.css` (donc comme preset « default ») et supprimer les autres presets. Le mécanisme de sélection devient inutile ; voir la décision D1 en §8.
5. Une variable de couleur propre à BLM (`--success`, `--tag-*`, `--brand-terracotta`…) n'est utilisable comme classe Tailwind (`bg-success`) que si une ligne `--color-*: var(--*)` est ajoutée au bloc `@theme inline` de `globals.css`. Le preset seul ne suffit pas.

### 1.2 Polices : le registre

| Élément | Fichier source | Fonctionnement |
|---|---|---|
| Registre | `src/lib/fonts/registry.ts` | 17 polices `next/font/google` instanciées (Inter, Geist, Geist Mono, DM Sans, Figtree, Public Sans, Lora, Playfair Display…) plus `GeistPixelSquare` du paquet `geist/font/pixel`. Chacune expose une variable CSS (`--font-geist`, `--font-inter`…). `fontRegistry` associe une clé à `{ label, font }` |
| Exports dérivés | idem | `fontKeys` (clés), `fontVars` (toutes les classes `font.variable` concaténées), `fontOptions` (pour le sélecteur) |
| Application | `src/app/layout.tsx` | `fontVars` est posé en `className` sur `<body>` (donc **toutes** les polices du registre sont déclarées) ; `data-font` sur `<html>` porte la clé choisie |
| Sélection | `globals.css` | `:root` définit `--font-sans: var(--font-geist)` et `--font-mono: var(--font-geist-mono)` ; une règle par police, `html[data-font="x"] body { --font-sans: var(--font-x) }`, change la police du texte ; `body { font-family: var(--font-sans) }` |
| Préférence | `preferences-config.ts` | Clé `font`, valeurs = `fontKeys`, défaut `"geist"`, cookie navigateur |

Ce que le registre accepte réellement : tout objet exposant une propriété `.variable` (c'est la seule propriété lue, dans `fontVars`) et rangé sous une entrée `{ label, font }`.
Geist et Geist Mono viennent de `next/font/google` (`Geist`, `Geist_Mono`), pas du paquet `geist` ; ce dernier ne sert qu'à `GeistPixelSquare`.
Points à connaître pour Fraunces (non présent dans le registre) :
- Il faut l'importer de `next/font/google`, lui donner une variable (par exemple `--font-fraunces`) et choisir ses axes ; **l'existence de `Fraunces` et de l'axe `opsz` dans la version de Next installée n'est pas vérifiée** (pas d'installation).
- Toute entrée ajoutée à `fontRegistry` devient aussi une **option du sélecteur de police** et une valeur autorisée de la préférence `font` (`fontKeys` alimente le registre des préférences). Pour une police réservée aux titres, il vaut mieux l'exporter à part et l'ajouter à `fontVars`, ou accepter qu'elle soit proposée comme police de texte.
- Le jeton `--font-heading` existe déjà dans `@theme inline` mais est un **alias de `--font-sans`** (`--font-heading: var(--font-sans)`). Il faut le repointer vers la variable de Fraunces pour que la classe `font-heading` rende Fraunces. Rien n'applique `font-heading` automatiquement aux `h1`/`h2` : il faut une règle de base ou une classe à chaque titre.
- La ligne `--font-sans: var(--font-sans)` de ce même bloc est une auto-référence ; son effet n'a pas été testé.
- Le registre charge 18 polices : l'impact sur le poids des pages n'est pas mesuré. L'élagage à Geist, Geist Mono et Fraunces est proposé (étape 2 du §7).

### 1.3 Préférences de mise en page

Toutes les préférences sont déclarées dans `src/lib/preferences/preferences-config.ts` (`PREFERENCE_REGISTRY`), valeurs dans `layout.ts` / `theme.ts`. Chacune a : valeurs autorisées, défaut, mode de persistance (`none`, `client-cookie`, `server-cookie`, `localStorage`) et attribut `data-*` posé sur `<html>`.
Le script de démarrage parcourt le registre : ajouter une préférence au registre suffit pour qu'elle soit appliquée au chargement.

| Clé | Valeurs | Défaut | Persistance | Effet |
|---|---|---|---|---|
| `theme_mode` | light, dark, system | light | cookie navigateur | classe `.dark` |
| `theme_preset` | liste générée | default | cookie navigateur | `data-theme-preset` |
| `font` | clés du registre | geist | cookie navigateur | `data-font` |
| `content_layout` | centered, full-width | centered | cookie navigateur | sélecteurs dans `dashboard/layout.tsx` : contenu centré, `max-w-screen-2xl` |
| `navbar_style` | sticky, scroll | sticky | cookie navigateur | en-tête collant avec flou |
| `sidebar_variant` | sidebar, inset, floating | sidebar | cookie (lue côté serveur) | variante de `Sidebar` |
| `sidebar_collapsible` | icon, offcanvas | icon | cookie (lue côté serveur) | repli en icônes ou hors écran |

- Lecture côté serveur : `getPreference` (`src/server/server-actions.ts`) lit le cookie dans `dashboard/layout.tsx` pour `sidebar_variant` et `sidebar_collapsible` (évite un saut de mise en page au rendu serveur). L'état ouvert/fermé de la sidebar est un cookie séparé, `sidebar_state`, écrit par `components/ui/sidebar.tsx`.
- Largeurs : `SidebarProvider` dans `dashboard/layout.tsx` force `--sidebar-width` à `calc(var(--spacing) * 68)` (17 rem, 272 px) alors que le défaut de `ui/sidebar.tsx` est 16 rem (256 px, valeur du design system) ; mode icône 3 rem (48 px, le design system dit 56 px) ; tiroir mobile 18 rem.
- Une page peut déclarer `data-content-padding="false"` pour passer en pleine largeur sans marge (utilisé par le Kanban).
- Le design system prévoit une densité de liste (confortable/compacte) mémorisée par utilisateur : le registre accepte un mode `localStorage` (type `definePreference`), mais le script de démarrage lit déjà `localStorage` ; la préférence pourrait y être ajoutée sans nouveau mécanisme (à confirmer à l'implémentation).

### 1.4 Navigation : ajouter un écran à la sidebar

1. Créer la page sous `src/app/(main)/dashboard/<écran>/page.tsx` (convention du template : composants propres à l'écran dans `<écran>/_components/`).
2. Ajouter une entrée dans `src/navigation/sidebar/sidebar-items.ts` : tableau de groupes `{ id: number, label?, items[] }` ; un item est soit `{ id, title, url, icon?, badge?, disabled?, newTab? }`, soit `{ id, title, icon?, subItems[] }` (un seul niveau de sous-menu).
3. `NavMain` (`dashboard/_components/sidebar/nav-main.tsx`) rend la liste : lien simple, `Collapsible` avec `ChevronRight` pivotant, ou menu déroulant quand la sidebar est repliée. La palette ⌘K (`header/search-dialog.tsx`, basée sur `cmdk`) est construite à partir de **la même liste** : un item ajouté à la sidebar apparaît dans la recherche sans autre travail.
4. Points à adapter : l'item actif d'un lien simple est `pathname === item.url` (exact : `/contacts/123` n'activerait pas « Contacts » ; seuls les parents utilisent `startsWith`) ; il n'y a **aucun filtrage par rôle** (rien d'équivalent au `usePermissions()` cité dans l'agent frontend) ; `NavMain` contient en dur un bouton « Quick Create » et un bouton « Inbox » ; il n'existe **pas de fil d'Ariane** dynamique (le composant `ui/breadcrumb` n'est utilisé que par `profile/page.tsx`).

## 2. Inventaire par chemin

Légende : les chemins sont relatifs à `src/` ; « (main) » = `app/(main)/`.

### 2.1 Garder tel quel

| Chemin | Décision | Justification |
|---|---|---|
| `lib/preferences/preference-runtime.ts`, `preferences-storage.ts`, `theme-utils.ts` | Garder | Mécanique de préférences générique, aucun texte visible |
| `stores/preferences/preferences-store.ts` | Garder | Store Zustand des préférences ; Zustand est déjà imposé par `code-style.md` |
| `lib/cookie.client.ts`, `lib/local-storage.client.ts` | Garder | Utilitaires sans texte visible |
| `scripts/theme-boot.tsx` | Garder (revoir à l'étape CSP) | Anti-scintillement ; utilise `dangerouslySetInnerHTML` sur un contenu statique propre au projet. `security.md` §7 l'interdit « sauf contenu assaini » : à signaler à `qa`, et une CSP stricte demandera un nonce ou un hash |
| `hooks/use-mobile.ts` | Garder | Requis par `ui/sidebar` |
| `components/ui/` : `sidebar`, `sheet`, `button`, `button-group`, `input`, `input-group`, `field`, `label`, `checkbox`, `select`, `textarea`, `badge`, `avatar`, `separator`, `skeleton`, `sonner`, `tooltip`, `dropdown-menu`, `command`, `table`, `pagination`, `popover`, `alert-dialog`, `dialog`, `tabs`, `progress`, `scroll-area`, `collapsible`, `empty`, `spinner`, `alert`, `kbd`, `toggle-group`, `card` | Garder | Servent les écrans de la Phase 1 (voir la liste justifiée dans `design-system.md` §11.2). Le seul défaut connu est l'import `cn` (§6, écart 3). Ces fichiers n'ont pas tous été lus en détail |
| `app/(main)/dashboard/_components/header/theme-switcher.tsx` | Garder, libellés à traduire | Bouton clair/sombre/système ; seul l'`aria-label` est en anglais |
| `postcss.config.mjs`, `tsconfig.json` (mode `strict`) | Garder | Compatibles avec les règles du projet |
| `.gitignore` | Garder, à comparer avec celui du projet | Non lu en détail |

### 2.2 Garder et adapter

| Chemin | Ce qu'il faut changer | Justification |
|---|---|---|
| `app/layout.tsx` | `lang="en"` en `fr` ; `metadataBase` (URL du démo) ; `metadata` ; **supprimer le Google Tag** (`G-JSJE619NQN`, script externe et script en ligne) ; conserver `ThemeBootScript`, `PreferencesStoreProvider`, `TooltipProvider`, `Toaster` | Suivi tiers du démo incompatible avec un CRM de données personnelles ; langue du PRD |
| `config/app-config.ts` | Nom (« BLM Consulting »), copyright, titre et description en français | Libellés visibles et métadonnées |
| `app/globals.css` | Valeurs par défaut ou import du preset BLM ; `@theme inline` complété (sémantiques, étiquettes) ; `--font-heading` repointé ; supprimer règles `[data-landing-*]`, `view-transition`, `@media print` (facture) ; réduire les règles `data-font` aux polices retenues | Mécanique de thème à garder, résidus de démo à retirer |
| `styles/presets/` | Remplacer `brutalist`, `soft-pop`, `tangerine` par `blm.css` (ou les supprimer, voir D1) | Identité visuelle uniquement dans le design system |
| `lib/preferences/preferences-config.ts` | `theme_preset.defaultValue` ; `font.defaultValue` ; éventuellement `theme_mode` par défaut | Point unique de choix des défauts |
| `lib/preferences/theme.ts` | Bloc généré à régénérer ; libellés `Light/Dark/System` et `Sidebar/Inset/Floating`… en français dans `layout.ts` et `theme.ts` | Libellés visibles |
| `lib/fonts/registry.ts` | Garder Geist et Geist Mono, ajouter Fraunces, retirer le reste et `GeistPixelSquare` | Identité typographique (design system §4) |
| `lib/utils.ts` | `formatCurrency` : locale `fr-FR` (ou supprimer, aucun montant en Phase 1) ; `getInitials` à garder ; **`cn` absent** | Voir écart 3 |
| `lib/data-table-features.ts` | Garder le principe (registre central des fonctionnalités de table) ; revoir la version de TanStack Table | Écart 1. Tri, filtres et pagination du template sont **côté client** ; la spec impose pagination, tri et recherche côté serveur (`listContacts`) |
| `server/server-actions.ts` | Garder `getPreference`/`setValueToCookie` ; renommer le fichier pour ne pas le confondre avec `server/actions/` du projet ; vérifier que `setValueToCookie` n'accepte que des clés de préférences | Action serveur générique qui écrit un cookie à partir d'une clé libre : à restreindre (`security.md` §1, validation d'entrée) |
| `proxy.disabled.ts` | Renommer en `proxy.ts` (convention Next 16) et y brancher la protection des routes (session BetterAuth) | La spec parle de « middleware » ; le template désactivé utilise le nom `proxy` (nom de fichier propre à Next 16, non vérifié sur la documentation installée) |
| `app/(main)/dashboard/layout.tsx` | Déplacer sous le groupe `(dashboard)` ; retirer `GitHubRepositoriesMenu`, `AccountSwitcher(users)` ; brancher la session ; garder la structure sidebar + en-tête + contenu | Structure à conserver, données de démo à retirer |
| `app/(main)/dashboard/_components/sidebar/app-sidebar.tsx` | Logo/nom, lien d'accueil (`/contacts`), supprimer `SupportCard` | Contenu de démo |
| `.../sidebar/nav-main.tsx` | Retirer « Quick Create »/« Inbox » ou les remplacer par « Nouveau contact » ; activer `startsWith` pour les liens ; filtrer par rôle (admin/editor/viewer) | Voir §1.4 |
| `.../sidebar/nav-user.tsx` | Utilisateur de la session ; libellés (Compte, Déconnexion) ; retirer « Billing »/« Notifications » | Données et libellés de démo |
| `.../header/search-dialog.tsx` | Libellés ⌘K en français ; ajouter la recherche de contacts plus tard (hors périmètre ?) | Dérivée de `sidebar-items.ts` |
| `.../header/layout-controls.tsx` | Libellés ; décider quels réglages exposer (preset et police retirés si l'identité est fixe) | Voir D1 et D2 |
| `navigation/sidebar/sidebar-items.ts` | Remplacer tous les groupes par : Contacts, Parcours commercial, Paramètres (Étapes, Étiquettes) | Voir §3 |
| `app/(main)/dashboard/kanban/` (`kanban.tsx`, `kanban-column.tsx`, `task-card.tsx`, `sortable-task-card.tsx`, `utils.ts`, `types.ts`) | Garder la structure glisser-déposer ; remplacer `Task`/colonnes fixes par contacts/Étapes ; supprimer onglets Board/List/Table, priorité, échéance, progression ; ajouter mise à jour optimiste + annulation | Écran de départ du Parcours commercial |
| `app/(main)/dashboard/users/_components/` (`users.tsx`, `users-table.tsx`, `users-columns.tsx`) | Base de la Liste : barre d'outils, colonnes avec avatar, pastilles, sélection, pagination ; retirer statut/équipe/rôle ; données serveur | Écran de départ de la Liste |
| `app/(main)/dashboard/tasks/_components/` (`tasks-toolbar.tsx`, `task-status-filter.tsx`, `task-priority-filter.tsx`) | Réutiliser le motif des filtres à facettes pour Type, Origine, Étiquette, Étape | Bon modèle de filtres combinables |
| `app/(main)/dashboard/roles/` | Seulement comme inspiration pour la gestion en tableau (Étapes, Étiquettes) ; sinon à supprimer | Aucun écran de rôles en Phase 1 (gestion des membres hors périmètre) |
| `app/(main)/auth/_components/login-form.tsx`, `register-form.tsx` | Traduire ; brancher BetterAuth ; supprimer l'affichage JSON des valeurs dans un toast (le formulaire actuel **affiche le mot de passe saisi** dans un toast de démo) ; ajouter « Mot de passe oublié ? » | Écart avec la règle `useActionState` (écart 4) |
| `app/(main)/auth/v1/*` ou `v2/*` | Garder **une seule** variante (mise en page), la déplacer sous `(auth)` ; textes en français | Deux variantes de démo |
| `app/(main)/unauthorized/page.tsx` | Traduire ; corriger le lien relatif `href="dashboard"` (ne mène pas à une route existante après le portage) ; vérifier la distinction avec « Introuvable » (V-17 du plan de tests) | Écran à conserver |
| `app/not-found.tsx` | Traduire, lien vers `/contacts`, `"use client"` probablement inutile | Page 404 |
| `app/(main)/dashboard/[...not-found]/page.tsx` | Traduire ou supprimer si `not-found` global suffit | Contenu non lu en détail |
| `components/ui/sonner.tsx` | Voir écart 3 : thème tiré de `next-themes` sans fournisseur correspondant | Toasts non alignés sur le mode sombre |
| `package.json` | Nom, version, dépendances (§4), scripts (`type-check`, `test`) | Voir §4 et §6 |
| `next.config.mjs` | Retirer la redirection `/dashboard` vers `/dashboard/default` ; conserver `reactCompiler` après décision ; ajouter les en-têtes de sécurité (`security.md` §8) ; `removeConsole` en production à confronter à la règle de logs structurés | Réglages de démo |
| `components.json` | Garder `radix-nova`, alias ; vérifier `baseColor` | Sert à la CLI shadcn |

### 2.3 Supprimer

| Chemin | Décision | Justification |
|---|---|---|
| `app/(external)/` (page d'accueil de démo, `landing.module.css`, `_components`, `_hooks`) | Supprimer | Page vitrine du démo, bouton GitHub (appel à l'API GitHub), hors périmètre. La racine `/` redirigera vers `/contacts` ou `/login` |
| `app/(main)/dashboard/{default,crm,finance,analytics,productivity,ecommerce,academy,logistics,infrastructure,file-manager,patient-monitoring}/` | Supprimer | Tableaux de bord de démonstration (données fictives, graphiques). Aucun tableau de bord en Phase 1. `crm/` n'est pas un CRM de contacts : c'est un tableau de bord de ventes (KPI, activité du pipeline, rappels, opportunités) |
| `app/(main)/dashboard/(legacy)/` | Supprimer | Variantes obsolètes |
| `app/(main)/dashboard/{products,invoice,calendar,tasks,profile,coming-soon}/` | Supprimer après avoir relevé les motifs utiles (formulaire dans un tiroir de `products`, tableau de `tasks`) | Écrans de démo hors périmètre |
| `app/(main)/chat/`, `app/(main)/mail/`, `app/(main)/dashboard/{chat,mail}/` | Supprimer | Hors périmètre (email en Phase 3 au plus tôt) |
| `data/users.ts`, tous les `data.ts`, `data.json`, `data.tsx` des écrans | Supprimer | Données d'exemple (noms réels de l'auteur, URL d'avatar GitHub) |
| `app/(main)/dashboard/_components/header/github-repositories-menu.tsx`, `sidebar/support-card.tsx`, `header/account-switcher.tsx` | Supprimer | Démo ; le sélecteur de compte ne correspond pas à l'auth du projet |
| `app/(main)/auth/_components/social-auth/google-button.tsx` | Supprimer **ou** adapter selon la décision sur Google (`/setup-auth google,email`) | Dépend de `simple-icons` |
| `components/simple-icon.tsx`, `components/date-range-picker.tsx`, `components/calendar/` | Supprimer (le sélecteur de dates sera réintroduit si le filtre par date de création est retenu, point ouvert 12 de la spec) | Calendrier de démo |
| `components/ui/` : `accordion`, `aspect-ratio`, `attachment`, `bubble`, `carousel`, `chart`, `code-block`, `context-menu`, `direction`, `hover-card`, `input-otp`, `marker`, `menubar`, `message`, `message-scroller`, `navigation-menu`, `questionnaire`, `resizable`, `slider`, `trace`, `item`, `radio-group`, `switch`, `toggle`, `native-select`, `combobox` (voir note), `drawer`, `breadcrumb` (voir note), `calendar` | Supprimer les fichiers non utilisés en Phase 1 (**suppression, pas modification** : voir écart 2) | Réduit les dépendances (`recharts`, `shiki`, `embla`, `input-otp`, `react-resizable-panels`, `@shadcn/react`). Notes : `combobox` (sélecteur d'étiquettes, dépend de `@base-ui/react`), `breadcrumb` (fil d'Ariane) et `drawer` (`vaul`) sont à réévaluer ; `calendar` seulement avec le filtre par date |
| `lib/highlighter.tsx`, `hooks/use-highlighted-code.ts`, `hooks/use-lg.ts` | Supprimer | Coloration de code (`shiki`) ; `use-lg` à vérifier à l'élagage |
| `styles/flag-icons/` | Supprimer | Drapeaux de démo |
| `app/{opengraph-image.png, opengraph-image.alt.txt, twitter-image.png, twitter-image.alt.txt, favicon.ico}` | Supprimer et remplacer par l'identité BLM quand elle existe | Images et textes alternatifs de l'auteur |
| `app/sitemap.ts`, `app/robots.txt` | Supprimer ou remplacer par un `robots` qui interdit tout | Le `robots.txt` du template **autorise** explicitement l'entraînement d'IA (`Content-Signal: ai-train=yes`) et référence le site de l'auteur ; incompatible avec une application privée |
| `vercel.json` | Supprimer | Redirection permanente de tout le trafic vers le domaine de démo de l'auteur (`studio-admin.arhamkhnz.com`) et build ignoré |
| `media/`, `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `LICENSE` | Ne pas copier (garder la mention de licence, voir D6) | Documentation du template. Lire la licence avant tout usage commercial : non faite dans cette analyse |
| `.husky/`, section `lint-staged` du `package.json` | Décision D5 | Le hook exécute `generate:presets` (via `ts-node`) puis `lint-staged` : à confronter à `.claude/hooks/pre-commit.sh` |
| `tsconfig.scripts.json`, `scripts/generate-theme-presets.ts`, dépendance `ts-node` | Garder seulement si le mécanisme de presets est conservé (D1) | Servent uniquement à générer `theme.ts` |

## 3. Correspondance écrans du template vers pages Phase 1

| Page Phase 1 (spec §7) | Écran de départ dans le template | Ce qui manque |
|---|---|---|
| `/contacts` Liste | `dashboard/users` (tableau, colonnes avatar/nom/email, pastilles, sélection, pagination) + filtres à facettes de `dashboard/tasks` | Pagination, tri et recherche **côté serveur** (`listContacts`) ; filtres Type/Origine/Étiquette/Étape combinables ; barre d'actions groupées (ajouter une étiquette, changer l'étape, exporter) ; bascule de densité ; état vide (« Importer »/« Créer un contact »), recherche sans résultat, squelettes, erreur avec « Réessayer » ; navigation clavier de la ligne ; bouton « Nouveau contact » (dialogue ou tiroir ; motif de formulaire dans `products`) ; export CSV |
| `/contacts/[id]` Fiche | Aucun équivalent direct. Pièces réutilisables : `dashboard/profile` (en-tête, blocs d'informations) | Deux zones (informations à gauche, fil d'Activités à droite) ; édition en ligne ; menus Type et Étape ; sélecteur d'Étiquettes ; Origine en lecture seule ; Score ; notes avec sauvegarde automatique ; fil d'Activités avec « Ajouter une note » ; suppression avec `DeleteConfirmationDialog` ; page « Introuvable » commune à « inexistant » et « autre workspace » |
| `/contacts/import` | Aucun. Pièces : `ui/progress`, `ui/field`, `ui/table`, `ui/alert`, `ui/empty` | Assistant en 3 étapes (dépôt, association des colonnes, aperçu de 5 lignes), progression par lots, rapport créés/doublons/erreurs, téléchargement du détail des erreurs ; analyse du CSV côté client (bibliothèque manquante, §4) ; ni `Dialog` ni page prévus dans le template |
| `/parcours` Kanban | `dashboard/kanban` (colonnes, cartes, glisser-déposer avec `@dnd-kit/react`, annulation par échap restaurant l'état antérieur) | Colonnes issues des Étapes (dynamiques) ; cartes de contacts ; compteurs ; filtres identiques à la Liste ; appel `changeContactStage` avec mise à jour optimiste, retour arrière et toast « Annuler » ; état de colonne vide ; alternative au clavier et annonces `aria-live` (le code du Kanban n'y fait **aucune référence** : à vérifier, voir D4) ; menu « Changer l'étape » par carte |
| `/parametres/etapes` | `dashboard/roles` (tableau de gestion) et `ui/table` | Création, renommage, couleur parmi 8 teintes, réordonnancement (glisser-déposer ou boutons), suppression refusée si l'Étape contient des contacts (`STAGE_NOT_EMPTY`), blocage de la dernière Étape |
| `/parametres/etiquettes` | Idem | CRUD du catalogue, couleur, pastille, comportement à la suppression (retrait des liaisons) |
| Connexion, inscription | `auth/_components/login-form.tsx`, `register-form.tsx` et une variante de mise en page (`auth/v1` ou `v2`) | Branchement BetterAuth, messages génériques (`security.md` §3), état de chargement du bouton, erreurs serveur ; création automatique du workspace à la première connexion (hors UI) |
| Mot de passe oublié | **Aucun** (le template n'a ni écran ni lien) | Page de demande et page de réinitialisation, en français (V-08 du plan de tests) |
| Page « non autorisé » | `(main)/unauthorized` | Traduction, lien de retour correct, test de la différence avec « Introuvable » |
| Coque de l'application | `dashboard/layout.tsx`, sidebar, en-tête | Sidebar filtrée par rôle, `NavUser` réel, fil d'Ariane optionnel, déconnexion |

## 4. Dépendances

Versions telles qu'écrites dans le `package.json` du template. **Aucune n'a pu être vérifiée sur le registre** (pas d'installation, pas d'accès à ces métadonnées dans cette analyse). Toute dépendance conservée passe par `dependency-guard` (`CLAUDE.md` §7 et §8).

### 4.1 À garder pour la Phase 1

| Paquet | Usage dans le template | Remarque |
|---|---|---|
| `next`, `react`, `react-dom` | Socle | Versions annoncées Next ^16.4.2, React ^19.3.1, non vérifiées ; `CLAUDE.md` dit Next 14 : à mettre à jour (spec §9 écart 21) |
| `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `tw-animate-css` | Styles | `tailwindcss ^4.1.5` et `@tailwindcss/postcss ^4.3.3` : plages différentes, cohérence à contrôler à l'installation |
| `radix-ui` | Primitives des composants `ui` (36 fichiers l'importent) | Garder |
| `class-variance-authority`, `lucide-react` | Variantes, icônes (`lucide-react ^1.61.0` : numéro de version que je ne peux pas confirmer) | Garder |
| `shadcn` | Importé par CSS : `@import "shadcn/tailwind.css"` dans `globals.css` | Garder tant que cet import existe |
| `sonner` | Toasts | Garder |
| `zustand` | Store des préférences ; imposé par `code-style.md` | Garder |
| `zod` (^4.6.7), `react-hook-form`, `@hookform/resolvers` | Formulaires | Zod 4 : l'API diffère de Zod 3 (`z.email()` utilisé par le template) ; aligner avec les schémas de la spec |
| `cmdk` | Palette ⌘K | Garder |
| `@tanstack/react-table` | Tableaux | **^9.3.1 dans le template, v8 imposée par les règles du projet** : voir écart 1 |
| `@dnd-kit/abstract`, `@dnd-kit/helpers`, `@dnd-kit/react` (^0.5.1) | Kanban | Nouvelle API `@dnd-kit/react`, différente de `@dnd-kit/core` citée par la spec ; version 0.x |
| `date-fns` | Dates | Utilisé dans 25 fichiers du template ; à conserver si le format relatif français est géré par `date-fns/locale/fr` (le design system prévoyait `Intl.RelativeTimeFormat`) |
| `@biomejs/biome`, `typescript`, `@types/node`, `@types/react`, `@types/react-dom` | Outils | Biome : voir écart 5 |

### 4.2 À retirer

| Paquet | Raison |
|---|---|
| `recharts`, `@fullcalendar/react`, `d3-geo`, `topojson-client`, `@types/d3-geo`, `@types/topojson-client`, `embla-carousel-react`, `input-otp`, `shiki`, `react-resizable-panels` | Utilisés seulement par des écrans ou composants de démo supprimés |
| `simple-icons` | Icône Google et pied de page de démo ; à garder si la connexion Google est retenue |
| `geist` | Ne sert qu'à `GeistPixelSquare` ; Geist vient de `next/font/google` |
| `temporal-polyfill` | Aucune importation dans `src/` (recherche textuelle) |
| `next-themes` | Utilisé uniquement par `ui/sonner.tsx`, sans fournisseur de thème correspondant : à remplacer par le store de préférences |
| `ts-node`, `husky`, `lint-staged` | Selon les décisions D1 et D5 |

### 4.3 À valider via `dependency-guard` (origine ou fiabilité non vérifiées)

| Paquet | Constat | Statut |
|---|---|---|
| `cn` ^0.5.0 | **Importé par les 59 composants `ui` et ~99 fichiers** à la place du `cn` habituel (`@/lib/utils`, fondé sur `clsx` + `tailwind-merge`, deux paquets absents du `package.json`). Je ne connais ni l'auteur ni le comportement exact de ce paquet. | **Origine et fiabilité non vérifiées.** Dépendance structurante : la remplacer par un `cn` local oblige à modifier 59 fichiers `ui` (écart 2). À trancher avant de copier (D3) |
| `@shadcn/react` ^0.3.1 | Importé seulement par `ui/questionnaire.tsx` et `ui/message-scroller.tsx` | **Origine non vérifiée.** Disparaît avec la suppression de ces deux composants |
| `@base-ui/react` ^1.9.0 | Importé seulement par `ui/combobox.tsx` | Non vérifié ; ne sert que si le sélecteur d'étiquettes est un `combobox` |
| `vaul` | `ui/drawer.tsx` | Non vérifié ; seulement si le tiroir mobile est retenu |
| `react-day-picker` ^10.0.2 | `ui/calendar.tsx` | Non vérifié ; seulement avec un filtre par date |
| `@tanstack/react-table` ^9.3.1 | Voir écart 1 | Non vérifié ; l'API (`useTable`, `tableFeatures`, `table.FlexRender`) diffère de la v8 |
| `@dnd-kit/react` 0.5.x | Voir §3 | Non vérifié ; accessibilité clavier à contrôler |
| `babel-plugin-react-compiler` ^1.0.0 | Active `reactCompiler: true` dans `next.config.mjs` | Non vérifié ; décider si on l'active |
| Bibliothèque d'analyse CSV | **Absente du template.** La spec (§5.1) demande un parsing client ; Papa Parse ou un parseur maison | À choisir (D7). Ne pas écrire un parseur sans cas de test : guillemets, séparateurs `;` et `,`, retours à la ligne dans un champ, BOM UTF-8 |
| Virtualisation (`@tanstack/react-virtual`) | Absente ; le design system l'exigeait au-delà de 200 lignes | Inutile si la pagination serveur de 50 lignes est conservée ; à confirmer |
| Authentification, base de données | Hors template (BetterAuth, Drizzle, `pg`) | ADR 001 |

## 5. Passage en français

| Élément | Où | Action |
|---|---|---|
| `<html lang="en">` | `app/layout.tsx` | `fr` |
| Titres et descriptions de page | `metadata` de chaque `page.tsx` et de `layout.tsx` (« Open Source … with shadcn/ui ») | Remplacer, retirer les `alternates.canonical` du démo |
| Libellés de la sidebar, ⌘K, en-tête | `sidebar-items.ts`, `nav-main.tsx`, `nav-user.tsx`, `search-dialog.tsx`, `layout-controls.tsx`, `theme-switcher.tsx` | Traduire, y compris `aria-label`, `sr-only` et `placeholder` |
| Libellés d'options | `lib/preferences/layout.ts` et `theme.ts` (Light, Dark, System, Sidebar, Inset, Floating, Centered, Full Width, Sticky, Scroll…) | Traduire |
| Composants `ui` | `Rows per page`, `Page x of y`, `No results.`, `Previous/Next`, `Close`, `Search…` | Les textes en dur dans `ui/` ne se changent pas sans modifier ces fichiers (écart 2) : passer par les props (`text=""` existe déjà pour `PaginationPrevious`), ou décider de modifier `ui/` pour les libellés par défaut ; **à recenser fichier par fichier avant le portage** |
| Messages de validation | Schémas Zod du template (« Please enter a valid email address. », etc.) | Messages Zod en français (V-04 du plan de tests) ; centraliser les libellés dans un fichier unique (V-06) |
| Données d'exemple | Noms réels de l'auteur, adresses `arhamkhnz.com`, avatar GitHub, textes marketing de l'auth (« Design. Build. Launch. Repeat. ») | Supprimer |
| Nombres, dates | `formatCurrency` (en-US/USD), `date-fns` sans locale | `fr-FR`, `date-fns/locale/fr` ou `Intl`, espaces fines des milliers (V-05) |
| Vocabulaire PRD Phase 1 §2 | Équivalences à appliquer : *pipeline* devient « Parcours commercial » / « Étapes » ; *tag* « Étiquette » ; *interaction* « Activité » ; *source* « Origine » ; *lead_score* « Score » ; types « Prospect », « Client », « Élève » | Termes interdits à l'écran : Pipeline, Tag, Lead, Stage, Kanban, Dashboard, Import (verbe anglais), Delete, Save, Cancel… (V-02). Les valeurs techniques (`prospect`, `student`, `stage_changed`, `manual_import`) passent par une fonction de libellés (V-03) |
| Pluriels | « 1 contact », « 4 200 contacts » | `Intl.PluralRules('fr')` |

## 6. Écarts avec les règles du projet (constatés, non tranchés)

| # | Écart | Source côté template | Règle du projet concernée |
|---|---|---|---|
| 1 | **TanStack Table v9** (`useTable`, `tableFeatures`, `table.FlexRender`, `Subscribe`) alors que les règles imposent la v8. Tri, filtre et pagination côté client | `package.json`, `lib/data-table-features.ts`, `users-table.tsx` | `code-style.md` (v8), spec §5 (serveur) |
| 2 | « Ne pas modifier `src/components/ui/` ni `components/calendar/` », et Biome exclut ces dossiers. Or le projet doit y changer des choses (import `cn`, éventuels libellés par défaut en anglais, cible tactile 44 px) | `AGENTS.md`, `biome.json` | Règle du template, pas du projet : à décider si elle est conservée (D3) |
| 3 | `cn` vient du paquet `cn` (pas de `clsx` ni `tailwind-merge`, `lib/utils.ts` sans `cn`) ; `ui/sonner.tsx` appelle `useTheme` de `next-themes` sans fournisseur : le thème des toasts ne suit pas le mode choisi (déduit, non testé) | `ui/*.tsx`, `ui/sonner.tsx` | `code-style.md` : imports `@/lib/...` |
| 4 | Formulaires de connexion/inscription en `react-hook-form` + `Controller` ; aucune action serveur | `auth/_components/*-form.tsx` | `code-style.md` : `useActionState` pour login/register |
| 5 | **Biome** (lint, format, tri des imports, guillemets doubles, 120 colonnes) ; le projet parle de lint + types + format dans `pre-commit.sh` sans nommer l'outil. Aucun script `type-check`, aucun test (Vitest, Playwright), aucun script `test` | `biome.json`, `package.json`, `AGENTS.md` (« no automated test command ») | `testing.md`, `CLAUDE.md` §7 |
| 6 | Règle de couleurs : « jetons sémantiques ; sinon couleur nommée de la palette Tailwind ; **pas de valeur arbitraire hex/RGB/HSL/OKLCH** » dans les écrans. Le design system ajoute des jetons (`--success`, `--tag-*`, `--brand-terracotta`) et des valeurs `oklch` dans les ombres | `AGENTS.md` | `design-system.md` §2, §3, §5 |
| 7 | Nommage des fichiers en `kebab-case.tsx` pour les composants (`app-sidebar.tsx`) ; la règle du projet dit `PascalCase.tsx` pour les composants, tout en montrant elle-même `app-sidebar.tsx`, `nav-main.tsx` en kebab-case dans son arborescence | tout le template | `code-style.md` (contradiction interne à la règle) |
| 8 | Structure : `app/(main)/dashboard/<écran>/_components/` (composants co-localisés) et sidebar dans `dashboard/_components/` ; le projet prévoit `app/(dashboard)/`, `components/` à plat par domaine, `server/actions`, `server/services` | arborescence | `code-style.md` « Structure des dossiers » |
| 9 | URLs sous `/dashboard/...` et redirection de `/dashboard` ; la spec veut `/contacts`, `/parcours`, `/parametres/...` | `next.config.mjs`, routes | spec §7 ; `testing.md` cite `/dashboard` pour le test du middleware |
| 10 | Pas de fil d'Ariane dynamique ni de `usePermissions()` ni de `DeleteConfirmationDialog` (la règle du template n'en parle pas) | `ui/alert-dialog` seul existe | agent frontend (`DeleteConfirmationDialog`, `DynamicBreadcrumbs`) |
| 11 | Google Tag, `robots.txt` autorisant l'entraînement d'IA, `vercel.json` redirigeant vers le démo : éléments externes actifs si le dossier est copié tel quel | `layout.tsx`, `robots.txt`, `vercel.json` | `security.md` §4, §8 |
| 12 | `dangerouslySetInnerHTML` (script de thème, Google Tag, `ui/chart.tsx`) | `layout.tsx`, `theme-boot.tsx` | `security.md` §7 |
| 13 | `removeConsole` en production supprime tous les `console.*` (y compris `console.error` des Server Actions) | `next.config.mjs` | `api-conventions.md` (logger structuré), skill `error-handling` |
| 14 | Hook Husky qui exécute `ts-node` et `git add` à chaque commit | `.husky/pre-commit` | `CLAUDE.md` §7 (hooks du projet), règle de commit (confirmation obligatoire) |
| 15 | Largeur du contenu `max-w-screen-2xl` en mode centré ; le design system borne la fiche à 1200 px | `dashboard/layout.tsx` | `design-system.md` §5 |
| 16 | Largeurs de sidebar : 272 px (surcharge du layout) et 48 px replié ; le design system dit 256 px et 56 px | `dashboard/layout.tsx`, `ui/sidebar.tsx` | `design-system.md` §5 |

## 7. Ordre de portage proposé

1. **Décisions préalables** (§8) : au minimum D1, D3 et D5 avant la copie ; les autres peuvent suivre.
2. **Copie du squelette** : créer l'application avec uniquement `app/layout.tsx`, `globals.css`, `config/`, `lib/`, `hooks/use-mobile.ts`, `stores/`, `scripts/theme-boot.tsx`, `components/ui/` nécessaires, `navigation/`, layout et composants du dashboard, `auth/`, `unauthorized`, `not-found`. Rien du reste (§2.3). Installer les seules dépendances du §4.1 après `dependency-guard`.
3. **Élagage** : retirer Google Tag, `vercel.json`, `robots.txt`, `sitemap.ts`, images de partage, données d'exemple, composants `ui` inutilisés et dépendances associées. Vérifier qu'aucune importation ne pointe vers un fichier supprimé.
4. **Vérification du socle** : build, lint Biome, ajout du script `type-check`. Aucune des commandes du template n'a été exécutée à ce jour.
5. **Passage en français** : `lang`, métadonnées, libellés d'options, navigation, composants d'interface, messages Zod, fichier central de libellés (§5).
6. **Thème BLM** (après validation de la palette par Medo, `CLAUDE.md` §8) : `blm.css`, `@theme inline`, `defaultValue`, registre de polices (Geist, Geist Mono, Fraunces), régénération de `theme.ts`, vérification des contrastes dans l'application.
7. **Coque** : groupes `(auth)` et `(dashboard)`, routes en français, `proxy.ts`, sidebar de la Phase 1 (Contacts, Parcours commercial, Paramètres), `NavUser` réel, filtrage par rôle, fil d'Ariane si retenu, `DeleteConfirmationDialog`.
8. **Authentification** : connexion, inscription, mot de passe oublié, « non autorisé », puis test de protection des routes.
9. **Paramètres** : `/parametres/etapes` et `/parametres/etiquettes` (CRUD simple, bon terrain d'essai pour tableau + dialogue).
10. **Liste** `/contacts` : tableau, filtres, recherche, actions groupées, états vide/chargement/erreur ; puis création manuelle.
11. **Fiche** `/contacts/[id]` : zone gauche, fil d'Activités, notes, suppression.
12. **Parcours commercial** `/parcours` : Kanban, annulation, alternative clavier.
13. **Import** `/contacts/import` : assistant en 3 étapes, lots, rapport, détail des erreurs.
14. **Passe transversale** : mobile 375 px, mode sombre, accessibilité clavier, vocabulaire (V-01 à V-08 du plan de tests).

## 8. Décisions (validées le 2026-10-22)

| # | Sujet | Décision |
|---|---|---|
| D1 | Thème BLM | Fichier de preset `blm.css` défini comme preset par défaut ; le mécanisme (générateur, `theme.ts`) est conservé pour une éventuelle marque paramétrable. Les trois presets d'origine sont retirés |
| D2 | Réglages utilisateur de `LayoutControls` | Retirer le choix de preset et de police ; garder la largeur du contenu et la mise en page de la sidebar |
| D3 | `components/ui/` et paquet `cn` | Remplacer le paquet `cn` par un `cn` local (`clsx` + `tailwind-merge`) dans `@/lib/utils`, par un remplacement mécanique de l'import (une seule fois). Ensuite `components/ui/` n'évolue que par la CLI shadcn. `@shadcn/react` n'est utilisé que par les composants à supprimer (`questionnaire`, `message-scroller`) |
| D4 | Table et glisser-déposer | TanStack Table **v9** et `@dnd-kit/react`, comme le template (règles et spec déjà alignées). Ajouter une alternative clavier au Kanban et son test |
| D5 | Outillage | Biome ; Husky + lint-staged conservés (un seul hook git actif, Husky) ; `.claude/hooks/pre-commit.sh` reste le contrôle complet à la demande (`/commit-ready`) ; ajout des scripts `type-check`, Vitest et Playwright. Le hook Husky d'origine lance `generate:presets` : à simplifier à l'initialisation |
| D6 | Licence | MIT, « Copyright (c) 2024 Mohammed Arham Khan » : conserver le fichier `LICENSE` du template et la mention |
| D7 | Lecture CSV | Papa Parse, à valider via `dependency-guard` |
| D8 | Connexion Google en Phase 1 | Non : email et mot de passe seulement ; `simple-icons` retiré |
| D9 | Page d'arrivée après connexion | `/contacts` |
| D10 | `reactCompiler` et `removeConsole` | `removeConsole` retiré (il supprimerait aussi les `console.error` des Server Actions) ; `reactCompiler` activé seulement si le build et les tests passent, décision à l'initialisation |

**Éléments du template à retirer avant tout usage** (constatés) : le Google Tag de `layout.tsx`, `vercel.json` (redirection vers le site de l'auteur), `robots.txt` (déclare `ai-train=yes`, à remplacer par un fichier qui refuse tout), les écrans, données et dépendances de démonstration, et l'affichage du mot de passe saisi dans le toast de connexion de démonstration (à confirmer à la lecture du fichier).

## 9. État du portage (init-mvp)

Coquille minimale obtenue le 2026-10-22 : `npm run type-check`, `npm run check` (31 infos de style non bloquantes, tri des classes Tailwind) et `npm run build` passent. Rien n'a été lancé dans un navigateur : le rendu visuel n'est pas vérifié.

**Copie source du template (lecture seule, hors dépôt)** : `/Users/traoreahmed/development/springboot/test-sb/frontend-template-next`

### Fait
- Routes (URLs en français) : `src/app/(dashboard)/` avec le shell du template (sidebar, en-tête, ⌘J, bascule de thème, préférences) et pages d'attente `/contacts`, `/parcours`, `/parametres/etapes`, `/parametres/etiquettes` ; `/` redirige vers `/contacts` (D9) ; `/non-autorise` et `not-found.tsx` en français.
- Authentification : une seule variante visuelle, `src/app/(auth)/` aux URLs `/connexion` et `/inscription`, validation Zod côté client en français, **aucun envoi** (le branchement BetterAuth revient à `/setup-auth`). Toast de démonstration, connexion Google (D8), `simple-icons` et « mot de passe oublié » retirés.
- Navigation : Contacts, Parcours commercial, groupe Paramètres (Étapes, Étiquettes). Lien actif aussi pour les sous-routes (`/contacts/123`). « Quick Create » et « Inbox » retirés de `NavMain`.
- Supprimés : écrans, données et composants de démonstration, `components/calendar`, `date-range-picker`, `simple-icon`, `styles/flag-icons`, `lib/highlighter`, hooks `use-highlighted-code` et `use-lg`, carte de support, menu de dépôts GitHub, sélecteur de compte, `favicon.ico` de l'auteur, résidus CSS (landing, vue de transition, impression de facture), police `GeistPixelSquare` (le paquet `geist` n'est pas installé).
- `ui/` : suppression de `calendar`, `carousel`, `chart`, `combobox`, `drawer`, `input-otp`, `message-scroller`, `questionnaire`, `resizable` (paquets absents). `cn` local dans `@/lib/utils` (D3), import remplacé dans 59 fichiers ; `ui/sonner.tsx` lit `resolvedThemeMode` du store de préférences au lieu de `next-themes`.
- D2 : `LayoutControls` sans choix de preset ni de police.
- Libellés d'options (`layout.ts`, `theme.ts`) et `formatCurrency` (EUR, `fr-FR`) en français.

### Reste à faire
- **Preset BLM** (D1) après validation du design system par Medo : `blm.css`, import dans `globals.css`, `@theme inline`, `defaultValue`, régénération de `theme.ts`, retrait des trois presets d'origine (non touchés pour l'instant), élagage du registre de polices (Geist, Geist Mono, Fraunces) et des règles `data-font`.
- Pages des épics 1.1 (contacts), 1.2 (parcours), 1.4 (Étapes, Étiquettes), états de chargement, vide et erreur, `DeleteConfirmationDialog`, fil d'Ariane éventuel.
- Authentification : BetterAuth, mot de passe oublié, `NavUser` réel (placeholder « Mon compte » aujourd'hui), déconnexion, `proxy.ts` (`proxy.disabled.ts` inchangé), filtrage de la navigation par rôle.
- `src/server/server-actions.ts` (restreindre `setValueToCookie` à des clés connues), `robots.txt` (déjà `Disallow: /`), icône et images de partage BLM.
- Libellés par défaut anglais éventuels dans `src/components/ui/` (non modifiés, règle D3).

### Écarts avec le plan
- Le raccourci de la palette est **⌘J** (code du template), pas ⌘K.
- Le groupe Paramètres est un groupe de sidebar avec libellé (deux liens), pas un parent repliable.
- `favicon.ico` supprimé sans remplaçant ; `GeistPixelSquare` retiré tôt (paquet `geist` absent) alors que l'élagage du registre était prévu à l'étape thème.
- `lib/data-table-features.ts` conservé (TanStack Table v9), mais sans écran qui l'utilise.

## 10. Authentification branchée (setup-auth)

### Fait
- `/connexion` : `authClient.signIn.email`, validation Zod en français, bouton désactivé avec indicateur pendant l'envoi, message unique « E-mail ou mot de passe incorrect » (jamais le texte du serveur), message distinct seulement pour la limitation de débit (429). Redirection vers `/contacts`. Case « Rester connecté » retirée (non branchée).
- `/inscription` : nom, e-mail, mot de passe (12 à 128 caractères) et confirmation, `authClient.signUp.email`. Server Component qui lit `AUTH_SIGNUP_ENABLED` : sans `"true"`, message « Les inscriptions sont fermées » sans formulaire ; le lien « S'inscrire » de `/connexion` est alors masqué.
- `NavUser` affiche le nom et l'e-mail réels et déconnecte (`authClient.signOut`, puis `/connexion`). Le layout `(dashboard)` appelle `getWorkspaceContext()` puis `auth.api.getSession`, redirige vers `/connexion` si l'un échoue et ne transmet que `{ name, email }`.
- Messages centralisés dans `src/app/(auth)/_components/auth-errors.ts`.

### À vérifier à l'exécution (base et navigateur requis)
- Inscription, connexion, déconnexion de bout en bout ; redirection vers `/contacts` et rafraîchissement de la session.
- Statut HTTP réellement renvoyé par BetterAuth (429 limitation, 403 inscription fermée) : les messages en dépendent.
- Comportement avec `AUTH_SIGNUP_ENABLED=false` (page et appel direct à l'API).
- Rendu visuel de l'alerte d'erreur, focus et lecture par lecteur d'écran, affichage à 375 px.
- Lien « Compte » du menu utilisateur retiré (aucune page de compte en Phase 1).

## Épic 1.1 : écrans des contacts

**Fait** (code écrit, `type-check` et `build` passent, rendu non testé) :
- `src/components/delete-confirmation-dialog.tsx` : confirmation de suppression partagée (AlertDialog, état « en cours », message d'erreur).
- Liste `/contacts` : tableau TanStack Table v9 en pagination manuelle côté serveur (`?page=n`), sans recherche, filtre, tri ni
  sélection (épic 1.4) ; état vide, `loading.tsx` en squelettes, `error.tsx` avec « Réessayer ». Dialogue « Nouveau contact »
  (react-hook-form + Zod, lien « Voir la fiche » sur doublon).
- Fiche `/contacts/[id]` : édition en ligne (e-mail, prénom, nom, téléphone, score), menus Type et Étape, étiquettes à lier ou
  délier, Origine en lecture seule, notes à sauvegarde automatique (800 ms et perte de focus), suppression réservée à l'admin,
  `not-found.tsx` et `loading.tsx`, panneau réservé au fil d'activité (épic 1.5). Rôle `viewer` : lecture seule.
- Correctif de traduction dans `ui/dialog.tsx` (bouton de fermeture : « Fermer »).

**À vérifier à l'exécution** :
- Rendu visuel, thème clair/sombre, affichage à 375 px (tableau défilant, fiche en une colonne).
- Les couleurs des pastilles d'Étape et d'Étiquette viennent de la base (hexadécimal) et sont appliquées en style en ligne : seule
  exception aux jetons du thème, à confirmer avec le design system.
- Navigation clavier de la ligne du tableau, du sélecteur d'étiquettes (Popover) et des menus Radix ; focus après Entrée/Échap.
- Sauvegarde des notes : frappes pendant un envoi, échec réseau puis « Réessayer », avertissement à la fermeture de l'onglet.
- Parcours doublon (création et modification d'e-mail), suppression (annuler puis confirmer), fiche d'un autre workspace.
- `error.tsx` utilise `retry` (API de Next 16.4) ; vérifier que le bouton « Réessayer » relance bien le rendu.
