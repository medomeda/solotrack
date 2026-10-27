# Design system : BLM Consulting CRM (Phase 1)

> **Statut (27/10/2026) : direction A « Pin & terre cuite » retenue** (voir `docs/design/direction-identite-et-orientation.md` et `docs/JOURNAL.md`).
> Nom de travail *Atelier BLM*, à vérifier avant publication. Marque blanche écartée pour l'instant. Reste à confirmer par Medo : les questions 1 à 4 du §0.
> Palette, jetons sémantiques et de teintes, et police des titres (Fraunces) appliqués au thème global le 27/10/2026 (`globals.css`, `src/lib/fonts/heading.ts`) ; les composants métier restent à reprendre au re-habillage.
>
> **Statut d'origine : Proposition, à valider par Medo, rien n'est implémenté.**
> Aucune identité visuelle de BLM Consulting n'existe dans le dépôt. Tout ce qui suit est une direction
> proposée, pas une identité connue. Tant que Medo n'a pas validé, aucun écran ne doit être codé (`CLAUDE.md` §8).

> **Base technique retenue (22/10/2026) : template « Studio Admin »** (auteur arhamkhnz, Next.js 16 + Radix `radix-nova` + Biome), copié puis élagué
> dans le projet : voir `docs/adr/002-base-frontend.md` (rédigé en parallèle) et l'inventaire `docs/design/plan-portage-template.md`.
> Le template fournit la **mécanique** (presets de thème, registre de polices, préférences de mise en page, sidebar, composants `ui`) ;
> l'**identité visuelle** (palette, typographie, composants métier) reste celle de ce document. Le §11 décrit comment elle s'insère dans le template.

## 0. Questions à poser à Medo avant validation

1. Existe-t-il déjà un logo, des couleurs ou une police (Canva, Systeme.io, réseaux sociaux) à reprendre ou à prolonger ?
2. Y a-t-il des couleurs à éviter (par exemple associées à un concurrent, ou qu'elle n'aime pas) ?
3. Ton souhaité : plutôt chaleureux et humain, ou plutôt sobre et « cabinet de conseil » ? (la proposition vise chaleureux, sobre.)
4. Les collaborateurs travailleront-ils longtemps sur l'outil chaque jour ? (Si oui, le mode sombre devient un vrai usage et pas un bonus.)
5. Le produit sera-t-il revendu sous la marque BLM ou en marque blanche ? (Détermine si la couleur de marque doit être paramétrable par espace de travail.)

## 1. Positionnement et principes

**Positionnement.** Un carnet de travail soigné, pas un tableau de bord de startup. Références structurelles : Linear
(densité, clavier), Attio (tableaux et fiches), Notion (calme, typographie). On emprunte leur rigueur, pas leur look.

| # | Principe | Test concret |
|---|---|---|
| 1 | **La donnée d'abord** : pas de décor autour des tableaux et du Kanban | Aucune carte, ombre ou bordure qui n'encadre pas une information |
| 2 | **Une seule couleur d'action** : le vert-bleu profond (`primary`) sert aux actions et à l'état actif | Il y a au plus 1 bouton `primary` par zone d'écran |
| 3 | **La chaleur vient des neutres et de la typographie**, pas de la saturation | Aucun fond d'écran saturé ; les neutres sont teintés (hue 85), jamais gris pur |
| 4 | **La couleur porte du sens** : étapes, étiquettes, statuts. Jamais seule (toujours doublée d'un libellé ou d'une icône) | L'écran reste compréhensible en niveaux de gris |
| 5 | **Dense mais respirable** : 5000 lignes lisibles sans fatigue | Hauteur de ligne de liste 44 px (confortable) ou 36 px (compacte) ; cible tactile ≥ 44 px sur mobile |

## 2. Palette

Méthode : toutes les valeurs sont en `oklch(L C h)`. Contrastes calculés avec
`/private/tmp/claude-501/-Users-traoreahmed-development-claudeapps-solotrack2/b17b5447-a90a-4327-92a0-bc241046727a/scratchpad/contrast.mjs`
(conversion oklch vers sRGB puis formule WCAG 2.x). Les couleurs hors gamut sRGB sont écrêtées avant calcul (c'est ce que
voit un écran sRGB) ; sur écran P3 le rendu peut différer légèrement. Le script est jetable et n'est pas dans le projet.

### 2.1 Direction recommandée : « Pin & terre cuite »

Trois couleurs de marque : **vert-bleu profond (pin)** pour l'action, **terre cuite** pour l'accent chaleureux
(points d'attention, éléments de marque, jamais pour du texte courant), **crème chaude** comme fond. Hors du violet et du bleu
générique des outils SaaS ; évoque confiance (profond) et sérénité (neutres chauds).

#### Marque et neutres (clair / sombre)

| Variable | Clair | Sombre | Rôle |
|---|---|---|---|
| `--background` | `oklch(0.985 0.004 85)` | `oklch(0.19 0.012 200)` | Fond de page |
| `--foreground` | `oklch(0.22 0.02 200)` | `oklch(0.95 0.006 85)` | Texte principal |
| `--card` | `oklch(0.995 0.003 85)` | `oklch(0.23 0.014 200)` | Cartes, panneaux, cartes Kanban |
| `--card-foreground` | `oklch(0.22 0.02 200)` | `oklch(0.95 0.006 85)` | |
| `--popover` / `--popover-foreground` | = card / = card-foreground | = card / = card-foreground | Menus, ⌘K |
| `--primary` | `oklch(0.40 0.07 195)` | `oklch(0.78 0.09 190)` | Actions, lien, état actif |
| `--primary-foreground` | `oklch(0.985 0.004 85)` | `oklch(0.20 0.03 200)` | Texte sur primary |
| `--secondary` | `oklch(0.955 0.008 85)` | `oklch(0.28 0.014 200)` | Boutons secondaires |
| `--secondary-foreground` | `oklch(0.22 0.02 200)` | `oklch(0.95 0.006 85)` | |
| `--muted` | `oklch(0.96 0.006 85)` | `oklch(0.27 0.014 200)` | Fonds discrets, survol de ligne |
| `--muted-foreground` | `oklch(0.50 0.015 85)` | `oklch(0.72 0.015 85)` | Texte secondaire, métadonnées |
| `--accent` | `oklch(0.94 0.03 55)` | `oklch(0.32 0.05 50)` | Surbrillance chaude (survol menu, sélection douce) |
| `--accent-foreground` | `oklch(0.35 0.08 45)` | `oklch(0.90 0.05 55)` | |
| `--brand-terracotta` (custom) | `oklch(0.62 0.13 45)` | `oklch(0.72 0.12 50)` | Accent de marque, éléments graphiques uniquement |
| `--border` | `oklch(0.91 0.008 85)` | `oklch(0.32 0.014 200)` | Séparateurs, bordures de cartes |
| `--input` | `oklch(0.62 0.012 85)` | `oklch(0.56 0.014 200)` | Bordure des champs (doit atteindre 3:1) |
| `--ring` | `oklch(0.55 0.09 195)` | `oklch(0.70 0.09 190)` | Anneau de focus |
| `--sidebar` | `oklch(0.97 0.007 85)` | `oklch(0.16 0.012 200)` | Fond de la barre latérale |
| `--sidebar-foreground` | `oklch(0.30 0.02 200)` | `oklch(0.92 0.006 85)` | |
| `--sidebar-primary` | = `--primary` | = `--primary` | |
| `--sidebar-primary-foreground` | = `--primary-foreground` | = `--primary-foreground` | |
| `--sidebar-accent` | `oklch(0.93 0.02 195)` | `oklch(0.28 0.03 195)` | Item actif |
| `--sidebar-accent-foreground` | `oklch(0.30 0.07 195)` | `oklch(0.90 0.06 190)` | |
| `--sidebar-border` | = `--border` | = `--border` | |
| `--sidebar-ring` | = `--ring` | = `--ring` | |

#### Couleurs sémantiques (texte / fond de pastille, clair puis sombre)

| Variable | Clair texte / fond | Sombre texte / fond |
|---|---|---|
| `--destructive` (bouton, erreur de champ) | `oklch(0.52 0.19 27)` | `oklch(0.70 0.17 25)` |
| `--success` / `--success-subtle` | `oklch(0.40 0.10 150)` / `oklch(0.95 0.04 150)` | `oklch(0.85 0.10 150)` / `oklch(0.30 0.06 150)` |
| `--warning` / `--warning-subtle` | `oklch(0.42 0.09 70)` / `oklch(0.96 0.06 85)` | `oklch(0.87 0.10 85)` / `oklch(0.31 0.06 75)` |
| `--error` / `--error-subtle` | `oklch(0.45 0.17 27)` / `oklch(0.95 0.03 27)` | `oklch(0.86 0.09 25)` / `oklch(0.32 0.08 27)` |
| `--info` / `--info-subtle` | `oklch(0.42 0.09 235)` / `oklch(0.95 0.025 235)` | `oklch(0.86 0.07 235)` / `oklch(0.30 0.06 235)` |

#### Ratios de contraste mesurés (script, WCAG 2.x)

| Paire | Clair | Sombre | Seuil |
|---|---|---|---|
| foreground / background | 16,49 | 15,92 | 4,5 |
| foreground / card | 16,97 | 14,54 | 4,5 |
| primary-foreground / primary | 8,50 | 9,33 | 4,5 |
| primary (lien, icône) / background | 8,50 | 9,56 | 4,5 |
| muted-foreground / background | 5,75 | 7,42 | 4,5 |
| muted-foreground / muted | 5,34 | 6,04 | 4,5 |
| muted-foreground / card | 5,92 | 6,78 | 4,5 |
| accent-foreground / accent | 9,71 | 9,46 | 4,5 |
| sidebar-foreground / sidebar | 12,40 | 15,29 | 4,5 |
| sidebar-accent-fg / sidebar-accent | 10,60 | 10,95 | 4,5 |
| destructive / background | 5,82 | 6,39 | 4,5 |
| success texte / fond | 7,71 | 8,74 | 4,5 |
| warning texte / fond | 7,59 | 8,93 | 4,5 |
| error texte / fond | 6,91 | 8,10 | 4,5 |
| info texte / fond | 7,22 | 8,94 | 4,5 |
| ring / background (non-texte) | 4,45 | 7,18 | 3 |
| input (bordure) / background (non-texte) | 3,49 | 3,98 | 3 |
| brand-terracotta / background (non-texte) | 3,66 | 7,15 | 3 |
| border / background (décoratif, non exigé) | 1,25 | 1,46 | 1 |

Corrections faites suite aux mesures : `--input` était à 2,56 (clair) et 2,49 (sombre), donc sous 3:1 ; valeurs relevées dans le tableau.
Limites : `--brand-terracotta` ne doit **pas** servir de couleur de texte (3,66 en clair, insuffisant pour du texte). Ratios non vérifiés :
états survol/pressé/désactivé des boutons (à contrôler à l'implémentation) et rendu sur écran P3.

### 2.2 Alternative : « Ardoise & prune »

Primaire bleu-ardoise froid (`oklch(0.42 0.06 250)`), accent prune (`oklch(0.45 0.12 340)`), neutres gris-bleu (hue 250).
Plus « cabinet de conseil / entreprises », moins chaleureux ; mieux adaptée si Medo vise surtout le public entreprises ou une
revente à des formateurs B2B. Risque : proche du bleu générique des SaaS. **Valeurs et contrastes non calculés**, à produire
si Medo choisit cette direction.

## 3. Couleurs des étiquettes et des colonnes du Parcours

8 teintes réparties sur la roue, sans violet-bleu (hue 290 évitée). Chaque teinte a 3 usages : fond de pastille, texte de pastille,
point/bandeau de colonne. Construction identique pour toutes (seule la hue change) :

| Usage | Clair | Sombre |
|---|---|---|
| Fond pastille `--tag-{nom}-bg` | `oklch(0.94 0.04 H)` | `oklch(0.30 0.06 H)` |
| Texte pastille `--tag-{nom}-fg` | `oklch(0.38 0.09 H)` | `oklch(0.87 0.08 H)` |
| Point / bandeau `--tag-{nom}-dot` | `oklch(0.60 0.14 H)` | `oklch(0.72 0.13 H)` |

| Nom (libellé) | H | Texte/fond clair | Texte/fond sombre | Point/page clair | Point/page sombre |
|---|---|---|---|---|---|
| Brique | 25 | 8,53 | 9,00 | 4,04 | 7,02 |
| Orange | 55 | 8,54 | 9,19 | 3,96 | 7,15 |
| Ocre | 90 | 8,41 | 9,22 | 3,78 | 7,40 |
| Olive | 130 | 8,25 | 9,25 | 3,62 | 7,71 |
| Menthe | 170 | 7,98 | 9,25 | 3,43 | 7,88 |
| Ardoise | 215 | 7,97 | 9,17 | 3,44 | 7,77 |
| Bleu | 255 | 8,39 | 9,15 | 3,80 | 7,42 |
| Prune | 340 | 8,68 | 9,15 | 4,07 | 6,98 |

Tous les textes dépassent 4,5 et tous les points dépassent 3 (mesuré). **Limite connue** : la distinction des teintes voisines
(Orange/Ocre, Menthe/Ardoise) n'est pas vérifiée pour les daltoniens ; d'où la règle « jamais la couleur seule »
(pastille = point + libellé). Étiquettes par défaut : `Chaud` = Brique, `Tiède` = Ocre, `Froid` = Ardoise. Étapes par défaut :
Nouveau = Ardoise, Contacté = Bleu, Qualifié = Ocre, Client = Olive, Élève actif = Menthe. L'utilisateur choisit parmi ces 8 (pas de couleur libre en Phase 1).

## 4. Typographie

| Rôle | Police (`next/font/google`) | Justification |
|---|---|---|
| Titres (h1, h2, titres d'écran, chiffres clés) | **Fraunces** (variable, axe `opsz`) | Serif chaleureux à contraste doux : donne le côté « carnet de coach » et distingue l'outil des SaaS tout-sans-serif. Réservé aux grands titres, jamais dans les tableaux |
| Texte, interface, tableaux | **Geist** | Sans-serif neutre, très lisible en petit, chiffres tabulaires natifs, rendu net en dense. Choix par défaut moderne mais délibéré, pas Inter |

Mécanique (template, `src/lib/fonts/registry.ts`) : Geist et Geist Mono sont déjà dans le registre, importés depuis `next/font/google`
(variables `--font-geist` et `--font-geist-mono`) et Geist est la police par défaut (`font.defaultValue = "geist"`). Fraunces n'y est pas : il faut l'ajouter
(détail et pièges au §11.3). L'existence de `Fraunces` et de son axe `opsz` dans la version de Next installée n'est pas vérifiée (rien n'est installé à ce jour).
Repli prévu si Fraunces pose problème : `Lora` ou `Playfair Display`, déjà dans le registre ; pour le texte, `Figtree` ou `Public Sans` (aussi présents).
Variables CSS cibles : `--font-sans` (Geist), `--font-heading` (Fraunces), `--font-mono` (Geist Mono).

| Style | Taille / interligne | Graisse | Police |
|---|---|---|---|
| Titre d'écran (h1) | 30 / 36 px | 600 | Fraunces |
| Titre de section (h2) | 22 / 28 px | 600 | Fraunces |
| Titre de panneau (h3) | 16 / 24 px | 600 | Geist |
| Corps | 14 / 20 px | 400 | Geist |
| Corps large (formulaires mobile, notes) | 16 / 24 px | 400 | Geist |
| Tableau, carte Kanban | 14 / 20 px (compacte : 13 / 18) | 400 ; en-têtes 500 | Geist |
| Métadonnée, pastille | 12 / 16 px | 500 | Geist |

Règles : `font-variant-numeric: tabular-nums` (`tabular-nums` Tailwind) sur toutes les colonnes de nombres et dates, compteurs de colonnes Kanban,
scores. Pas de majuscules forcées sur les en-têtes. Longueur de ligne des notes ≤ 70 caractères.
Taille minimale 12 px ; champs de saisie à 16 px sur mobile (évite le zoom iOS).

## 5. Grille, espacements, rayons, ombres

| Élément | Valeur |
|---|---|
| Échelle d'espacement (base 4 px) | 4, 8, 12, 16, 24, 32, 48, 64 (Tailwind `1, 2, 3, 4, 6, 8, 12, 16`) |
| Marge de page | 16 px mobile, 24 px tablette, 32 px bureau |
| Largeur de contenu | Liste/Kanban : pleine largeur ; fiche contact et formulaires : max 1200 px |
| Sidebar | 256 px ouverte, 56 px réduite, tiroir (Sheet) sous 768 px. Le template donne 256 px par défaut dans `ui/sidebar.tsx` mais son layout force 272 px, et 48 px replié : à aligner (§12) |
| Fiche contact | 2 colonnes `grid-cols-[minmax(0,2fr)_minmax(0,3fr)]` dès 1024 px, une colonne en dessous (infos puis fil) |
| Kanban | colonnes 288 px, écart 12 px, défilement horizontal, `scroll-snap` sur mobile |
| Rayons | `--radius: 0.5rem` ; pastille et avatar `9999px` ; champ/bouton `md` (6 px) ; carte et panneau `lg` (8 px) ; boîte de dialogue `xl` (12 px) |
| Ombres | Surtout aucune : la hiérarchie se fait par `border` et fond. Niveau 0 : plat + bordure (cartes, tableau). Niveau 1 : `0 1px 2px oklch(0.22 0.02 200 / 0.08)` (carte Kanban au repos). Niveau 2 : `0 8px 24px oklch(0.22 0.02 200 / 0.14)` (menu, popover, carte en cours de glissement, dialogue). Mode sombre : même ombre, `/ 0.4` |

| Densité de la Liste | Confortable (défaut) | Compacte |
|---|---|---|
| Hauteur de ligne | 44 px | 36 px |
| Padding horizontal cellule | 16 px | 12 px |
| Corps | 14 px | 13 px |
| Avatar | 28 px | masqué |
| Bascule | Bouton dans la barre d'outils, mémorisé par utilisateur (`localStorage`) | |

## 6. Composants clés

### 6.1 Tableau de contacts (TanStack Table ; version v8 ou v9 à trancher, §12)
| État | Rendu |
|---|---|
| En-tête | Fond `--background`, texte `--muted-foreground` 12 px 500, bordure basse, collant (sticky) ; flèche de tri lucide `ArrowUp`/`ArrowDown` sur la colonne triée |
| Ligne repos | Fond transparent, séparateur `--border` |
| Ligne survolée | Fond `--muted` ; curseur main (clic = ouvre la fiche) |
| Ligne sélectionnée | Fond `--accent`, barre gauche 2 px `--primary` ; case cochée |
| Ligne focus clavier | Anneau `--ring` 2 px en retrait (inset) |
| Actions groupées | Barre flottante en bas de l'écran dès 1 sélection : « N sélectionnés » + `Ajouter une étiquette`, `Changer l'étape`, `Exporter la sélection` + `Tout désélectionner`. Pas de suppression en masse (PRD §3.7) |
| Nom + email | Nom 500 en `--foreground`, email `--muted-foreground` sous le nom (confortable) ou à côté (compacte) |
| Virtualisation | Obligatoire au-delà de 200 lignes (5000 contacts) ; pagination 50 par défaut |

### 6.2 Carte Kanban (Parcours commercial)
| État | Rendu |
|---|---|
| Colonne | Fond `--muted` à 60 %, en-tête : point de couleur d'étape + nom + compteur `tabular-nums` ; « Aucun contact à cette étape » en `--muted-foreground` |
| Carte repos | `--card`, bordure `--border`, ombre niveau 1, padding 12 px, rayon `lg` : nom (500), origine (12 px, muted), pastilles d'étiquettes (max 3, puis « +N ») |
| Carte survolée | Bordure `--input`, poignée de glisser (`GripVertical`) visible |
| Carte focus | Anneau `--ring` |
| Carte en glissement | Ombre niveau 2, légère rotation 0 (pas de rotation décorative), opacité 100 %, curseur `grabbing` |
| Emplacement d'origine pendant le glisser | Cadre en pointillés `--border`, fond transparent |
| Colonne cible | Fond `--accent`, bordure 1,5 px `--primary` |
| Dépôt | Carte s'insère, courte surbrillance `--accent` 600 ms ; toast « Déplacé vers {Étape} » avec bouton `Annuler` |
| Échec serveur | Carte revient à sa place, toast d'erreur avec `Réessayer` |

### 6.3 Pastille d'étiquette
Forme : hauteur 22 px, rayon plein, padding 8 px, point 6 px + libellé 12 px 500, couleurs du §3.
États : défaut ; avec `X` de retrait (sélecteur, fiche) ; survol du `X` : fond du texte à 12 % ; désactivée : opacité 60 %.
Libellé tronqué à 20 caractères avec `title`/tooltip.

### 6.4 Fiche contact (deux zones)
| Zone | Contenu et états |
|---|---|
| Gauche : informations | Titre Fraunces (nom) ; champs **éditables en ligne** : repos = texte avec crayon `Pencil` au survol ; clic/Entrée = champ ; `Entrée` ou perte de focus = enregistre ; `Échap` = annule ; enregistrement = petit `Loader2` ; succès = coche `Check` 1 s ; erreur = bordure `--destructive` + message sous le champ. Type, Étape : menus déroulants. Origine : texte seul avec cadenas `Lock` et infobulle « Non modifiable ». Notes libres : zone de texte, sauvegarde auto 800 ms après la dernière frappe, mention « Enregistré » / « Enregistrement… » |
| Droite : fil d'activité | Bouton `Ajouter une note` en tête. Liste inversée ; chaque entrée : icône lucide sans cercle (`UserPlus` création, `ArrowRightLeft` changement d'étape, `StickyNote` note), description, temps relatif en `--muted-foreground` (date complète en infobulle). Ligne verticale 1 px `--border` reliant les entrées. Vide : « Aucune activité pour le moment ». Chargement : 4 squelettes |
| Zone de danger | Bas de la zone gauche, séparée : bouton `Supprimer ce contact` (variante contour destructive) |

### 6.5 Assistant d'import (3 étapes, dans un `Dialog` large ou une page)
| Étape | Contenu |
|---|---|
| Indicateur | Étapes « 1 Association · 2 Aperçu · 3 Rapport » : étape courante en `--primary`, faites avec `Check`, à venir en muted |
| 0. Dépôt | Zone de dépôt en pointillés `--border`, au survol de fichier fond `--accent` ; `.csv` uniquement ; erreur de format affichée sous la zone |
| 1. Association | Une ligne par colonne du CSV : nom détecté + 3 valeurs d'exemple + `Select` de champ (Email obligatoire, Prénom, Nom, Téléphone, Ignorer). Bouton `Continuer` désactivé tant qu'Email n'est pas associé, avec message expliquant pourquoi |
| 2. Aperçu | Tableau des 5 premières lignes mappées ; lignes invalides signalées par `--error-subtle`. Boutons `Retour` / `Importer N contacts` |
| Progression | `Progress` + « 3 200 / 5 000 », bouton `Annuler` désactivé une fois lancé ; annonce `aria-live="polite"` |
| 3. Rapport | Trois blocs en ligne, séparés par bordure (pas de cartes ombrées) : **Créés** (`success`, `CircleCheck`), **Doublons ignorés** (`warning`, `Copy`), **Erreurs** (`error`, `CircleAlert`) ; chiffres Fraunces 30 px `tabular-nums`. Lien `Télécharger le détail des erreurs (CSV)` ; bouton `Voir les contacts` |

### 6.6 États transverses
| État | Règle |
|---|---|
| Vide (Liste) | Titre Fraunces « Votre base de contacts commence ici », une phrase, boutons `Importer des contacts` (primary) et `Créer un contact` (contour). Icône lucide 24 px muted, sans cercle. Pas d'illustration |
| Vide (recherche) | « Aucun contact ne correspond. » + bouton `Réinitialiser les filtres` |
| Squelettes | `Skeleton` à la forme exacte de la ligne / carte (mêmes hauteurs, aucun saut de mise en page), 8 lignes ou 3 cartes par colonne ; pulsation lente 1,6 s |
| Erreur | Bandeau `--error-subtle` + `CircleAlert` + message clair en français + bouton `Réessayer`. Erreur de champ : texte `--destructive` sous le champ, `aria-describedby` |
| Suppression | `DeleteConfirmationDialog` (AlertDialog) : titre « Supprimer {Prénom Nom} ? », description « Cette action est définitive : la fiche et son historique seront supprimés. », boutons `Annuler` (focus initial) et `Supprimer définitivement` (destructive) |

## 7. Iconographie

- Bibliothèque unique : **lucide-react**.
- Taille : 16 px dans les boutons, tableaux et menus ; 20 px en navigation latérale ; 24 px dans les états vides. Épaisseur `strokeWidth` 1.75 partout.
- Couleur : `currentColor` ; icônes d'information en `--muted-foreground`.
- Jamais d'emoji comme icône. Jamais d'icône dans un cercle ou carré de couleur pastel. Icône seule = `aria-label` + infobulle obligatoires.

## 8. Mouvement

| Usage | Durée | Courbe |
|---|---|---|
| Survol, focus, changement de couleur | 120 ms | `ease-out` |
| Ouverture de menu / popover / infobulle | 150 ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Dialogue, tiroir, ouverture de sidebar | 200 ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Glisser-déposer : retour / insertion de carte | 180 ms | `cubic-bezier(0.2, 0, 0, 1)` |
| Squelette | 1,6 s en boucle | `ease-in-out` |

Glisser-déposer : seuil d'activation 4 px (évite le déclenchement au clic), défilement automatique du conteneur aux bords (zone 48 px), mise à jour
optimiste puis rollback si l'action échoue. Aucune animation > 300 ms, aucun effet de rebond.
`prefers-reduced-motion: reduce` : toutes les transitions deviennent instantanées (≤ 1 ms), squelettes sans pulsation, défilement automatique sans lissage ;
l'information reste portée par la couleur et le texte, pas par l'animation.

## 9. Accessibilité

| Sujet | Règle |
|---|---|
| Contraste | Texte ≥ 4,5:1, composants et focus ≥ 3:1 (voir §2, mesuré) ; à re-vérifier si une valeur change |
| Focus | Anneau 2 px `--ring` + décalage 2 px sur tout élément interactif (`:focus-visible`), jamais `outline: none` seul |
| Cibles tactiles | ≥ 44 × 44 px sur mobile (ligne de liste, case à cocher avec zone étendue, boutons d'icône) ; 32 px minimum en bureau compact |
| Clavier : tableau | Flèches haut/bas entre lignes, `Entrée` ouvre la fiche, `Espace` coche |
| Clavier : Kanban (alternative au glisser-déposer) | `Tab` atteint chaque carte ; `Espace` la « saisit » ; flèches gauche/droite changent de colonne, haut/bas réordonnent ; `Espace` dépose, `Échap` annule. Annonces `aria-live` (« Carte Prénom Nom, étape Qualifié, position 2 sur 5 »). Alternative sans glisser : menu `Changer l'étape` sur chaque carte (bouton `…`) et dans la fiche contact |
| Pastilles | Texte lisible, jamais la couleur seule |
| Formulaires | `Label` visible, erreurs reliées par `aria-describedby`, `aria-invalid`, focus sur le premier champ en erreur |
| Mobile 375 px | Liste : colonnes Nom + Étape visibles, le reste dans la fiche ; Kanban en défilement horizontal avec accroche ; barre d'actions groupées plein largeur |
| Langue | `<html lang="fr">`, dates relatives en français (`Intl.RelativeTimeFormat('fr')`) |

## 10. À faire / à éviter

| À faire | À éviter |
|---|---|
| Neutres chauds teintés + un primaire profond (vert-bleu) | Dégradés violet-bleu génériques, fonds dégradés décoratifs |
| Icône lucide nue, `currentColor`, 16-20 px | Icônes enfermées dans des cercles ou carrés pastel |
| Hiérarchie par bordure, fond et espacement ; ombre seulement sur ce qui flotte (menu, carte glissée) | Cartes toutes identiques avec la même ombre légère uniforme |
| Icônes lucide avec libellé pour les types d'activité | Emoji utilisés comme icônes fonctionnelles |
| Ouvrir sur la tâche (la Liste, le Parcours) avec un en-tête compact | Hero centré + trois colonnes de fonctionnalités |
| Squelettes à la forme exacte du contenu | Spinner générique plein écran |
| Couleur = sens (étape, statut) toujours doublée d'un texte | Couleur seule pour porter une information |
| Un seul bouton primaire par zone | Plusieurs boutons pleins concurrents |
| Fraunces seulement pour titres et chiffres clés | Serif dans les tableaux, ou 3 polices et plus |
| `DeleteConfirmationDialog` avec action destructive nommée | `confirm()` natif, bouton « OK » ambigu |
| Textes d'interface du vocabulaire officiel (Étape, Étiquette, Activité, Origine, Parcours commercial) | Anglicismes visibles (Pipeline, Tag, Lead) |

## 11. Thème BLM pour le template

Le template ne demande pas d'écrire un `globals.css` : il charge ses thèmes depuis `src/styles/presets/`. L'identité BLM devient **un nouveau preset**
(détails de la mécanique et des fichiers sources : `docs/design/plan-portage-template.md` §1). Rien de ce qui suit n'est implémenté.

### 11.1 Fichier de preset `src/styles/presets/blm.css`

- En-tête de commentaire `label: BLM` et `value: blm` (lus par le générateur de la liste des presets).
- Deux blocs : `:root[data-theme-preset="blm"]` (clair) et `.dark:root[data-theme-preset="blm"]` (sombre), avec les valeurs du §2.1.
- Importé dans `src/app/globals.css` (`@import`), comme les presets existants, qui sont remplacés ou supprimés.
- La liste affichée dans l'interface (`src/lib/preferences/theme.ts`, bloc généré) est mise à jour par `npm run generate:presets` ; sans cela `blm` n'est pas une valeur autorisée.

Variables à définir dans le preset (le template redéfinit l'ensemble complet dans chaque preset) :

| Groupe | Variables |
|---|---|
| Surfaces et texte | `--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--muted`, `--muted-foreground` |
| Marque | `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--accent`, `--accent-foreground` |
| Contours | `--border`, `--input`, `--ring`, `--radius` (`0.5rem`) |
| Destructive | `--destructive` |
| Barre latérale | `--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border`, `--sidebar-ring` |
| Ombres | `--shadow-2xs` à `--shadow-2xl` : sans elles, les classes `shadow-*` ne rendent rien pour un preset non « default » (comportement déduit du CSS du template). Correspondance proposée : `2xs`, `xs` = aucune ; `sm`, `shadow` = niveau 1 du §5 ; `md` à `2xl` = niveau 2. À contrôler à l'implémentation, car certains composants `ui` utilisent `shadow-xs` |
| Graphiques | `--chart-1` à `--chart-5` : définis par le template mais sans usage en Phase 1 (aucun graphique) ; à renseigner par prudence ou à retirer avec `ui/chart` |
| Ajouts BLM (hors liste du template) | `--brand-terracotta`, `--success`, `--success-subtle`, `--warning`, `--warning-subtle`, `--error`, `--error-subtle`, `--info`, `--info-subtle`, `--tag-{brique,orange,ocre,olive,menthe,ardoise,bleu,prune}-{bg,fg,dot}` (formule du §3) |

Pour que les ajouts BLM soient utilisables comme classes Tailwind (`bg-success-subtle`, `text-tag-brique-fg`…), ajouter les lignes `--color-*: var(--*)` correspondantes au
bloc `@theme inline` de `globals.css` (le preset seul ne suffit pas). `--error` et `--destructive` restent deux jetons distincts, comme au §2.1.

### 11.2 Choix du preset par défaut (mécanisme réel)

1. `src/lib/preferences/preferences-config.ts` : `PREFERENCE_REGISTRY.theme_preset.defaultValue` (aujourd'hui `"default"`) devient `"blm"`.
2. `src/app/layout.tsx` écrit cette valeur dans `<html data-theme-preset>` au rendu serveur ; le script `ThemeBootScript` (dans `<head>`) la remplace par le cookie `theme_preset` du navigateur s'il existe et reste dans la liste autorisée.
3. Le mode (`light`, `dark`, `system`) suit le même schéma (`theme_mode`, défaut `light`) : le choix du mode par défaut est lié à la question 4 du §0.
4. Un navigateur ayant déjà un cookie d'un ancien preset le conserve tant que ce preset existe dans la liste.
5. **Variante (décision D1 du plan de portage)** : écrire les valeurs BLM directement dans les blocs `:root` et `.dark` de `globals.css` (preset « default »), supprimer les autres presets et le sélecteur. Plus simple, sans générateur ; moins évolutif si la couleur de marque doit devenir paramétrable (question 5).

### 11.3 Polices par le registre

- Registre : `src/lib/fonts/registry.ts`. Une entrée = `{ label, font }` où `font` est le résultat d'un appel `next/font` ; le seul champ lu par le template est `font.variable` (concaténé dans `fontVars`, posé sur `<body>`).
- **Geist** (texte) et **Geist Mono** (mono) : déjà présents, aucune installation.
- **Fraunces** (titres) : à ajouter au registre avec sa propre variable (par exemple `--font-fraunces`).
- Pièges relevés : (a) toute entrée du registre devient aussi une option du sélecteur de police et une valeur autorisée de la préférence `font` ; une police réservée aux titres doit donc être exportée à part ou le sélecteur retiré ; (b) `--font-heading` existe dans `@theme inline` mais pointe sur `--font-sans` : il doit pointer sur Fraunces ; (c) rien n'applique `font-heading` aux `h1`/`h2` : règle de base ou classe explicite ; (d) le registre charge 18 polices : l'élagage à trois polices est proposé, effet sur le poids non mesuré.
- Les règles `html[data-font="…"] body { --font-sans: … }` de `globals.css` ne gardent que les polices conservées.

### 11.4 Composants `ui` du template qui servent à la Phase 1

Remplace l'ancien ordre d'installation par la CLI : ces composants sont déjà dans `src/components/ui/` du template et sont copiés, pas installés.

| Besoin | Composants `ui` du template |
|---|---|
| Socle | `button`, `button-group`, `input`, `input-group`, `field`, `label`, `checkbox`, `select`, `textarea`, `badge`, `separator`, `skeleton`, `sonner`, `tooltip`, `spinner`, `kbd` |
| Structure | `sidebar`, `sheet`, `dropdown-menu`, `command` (⌘K), `avatar`, `collapsible`, `breadcrumb` (si fil d'Ariane retenu) |
| Liste et Paramètres | `table`, `pagination`, `popover`, `alert-dialog` (base de `DeleteConfirmationDialog`), `toggle-group` (densité), `empty` (états vides), `alert` (bandeau d'erreur) |
| Fiche et import | `dialog`, `tabs`, `progress`, `scroll-area`, `card` (usage rare, §10) |
| Selon décision | `combobox` (sélecteur d'étiquettes ; dépend de `@base-ui/react`), `calendar` (filtre par date, point ouvert 12), `drawer` (tiroir mobile) |
| À supprimer | `accordion`, `aspect-ratio`, `attachment`, `bubble`, `carousel`, `chart`, `code-block`, `context-menu`, `direction`, `hover-card`, `input-otp`, `item`, `marker`, `menubar`, `message`, `message-scroller`, `native-select`, `navigation-menu`, `questionnaire`, `radio-group`, `resizable`, `slider`, `switch`, `toggle`, `trace` |

Composants métier à créer (absents du template) : `DeleteConfirmationDialog`, pastille d'étiquette, carte de contact du Kanban, ligne éditable en ligne, fil d'Activités, assistant d'import.
Dépendances hors `ui` à soumettre à `dependency-guard` : TanStack Table (version à trancher), bibliothèque de glisser-déposer (le template embarque `@dnd-kit/react` 0.x), analyse CSV (absente du template), `cn` et `@shadcn/react` (origine non vérifiée) ; voir `plan-portage-template.md` §4.

Le mode sombre est livré dès la Phase 1 (variables déjà définies, mécanisme du template : classe `.dark` + attribut `data-theme-mode`) ; si Medo n'en a pas l'usage, il reste désactivable sans refonte.

## 12. Points de vigilance (règles du template qui rencontrent ce design system)

| # | Point | Détail | Conséquence à trancher |
|---|---|---|---|
| 1 | Couleurs arbitraires interdites | Le `AGENTS.md` du template demande des jetons sémantiques ou une couleur nommée de la palette Tailwind, jamais d'`oklch`/hex arbitraire dans les écrans | Les couleurs du §2 et §3 passent **toutes** par des jetons déclarés dans le preset (aucune valeur dans les composants) ; les valeurs `oklch` des ombres du §5 restent confinées au preset |
| 2 | « Ne pas modifier `src/components/ui/` » | Plusieurs besoins du design touchent ces composants : cible tactile 44 px, libellés par défaut en anglais, import `cn` | Soit tout par `className` à l'usage, soit la règle est assouplie pour le projet |
| 3 | Palette non validée | La mécanique du template est neutre visuellement, mais le preset par défaut serait BLM : un preset non validé deviendrait visible partout | Garder la palette « non validée par Medo » et ne rien coder avant validation (`CLAUDE.md` §8) |
| 4 | Largeur du contenu | Mode `centered` = `max-w-screen-2xl` ; le design borne la fiche à 1200 px | Contrainte locale sur la page Fiche |
| 5 | Sidebar | 272 px (layout du template), 256 px (défaut du composant), 48 px replié, contre 256 / 56 px ici | Aligner sur le design ou l'inverse |
| 6 | Réglages utilisateur du template | `LayoutControls` laisse changer preset, police, variante de sidebar : l'identité n'est plus garantie | Retirer ou limiter ces réglages |
| 7 | Dépendance TanStack Table v9 | Le §6.1 est rédigé pour la v8 (règle du projet) | Version à choisir avant d'écrire le tableau |
| 8 | Accessibilité du glisser-déposer | Le §9 exige une alternative clavier et des annonces `aria-live` ; le code du Kanban du template n'en contient pas de trace visible (comportement de `@dnd-kit/react` non vérifié) | Prévoir le menu « Changer l'étape » et un test clavier |
| 9 | Contrastes | Les ratios du §2 ont été calculés hors template ; les composants `ui` ajoutent leurs propres opacités (`/50`, `/80`, `disabled:opacity-50`) | Revérifier dans l'application (états survol, désactivé, anneau de focus) |
| 10 | Ombres | Les composants `ui` utilisent des classes `shadow-*` ; le design veut surtout aucune ombre | Définir les variables `--shadow-*` en conséquence (§11.1) |
