# Direction d'identité et d'orientation — proposition à valider

> **Statut : recommandations appliquées le 27/10/2026** (direction A, ordre 1.3 → 1.4 → 1.5, « Parcours » et « Segment » ; public/organisation reportés ; marque blanche écartée). Voir `docs/JOURNAL.md`. Le texte ci-dessous est la proposition d'origine.
> Tant que Medo n'a pas tranché (§6), le journal (`docs/JOURNAL.md`) reste la seule trace de ce chantier.
> Cadrage reçu : *identité et produit refondus, code conservé ; base de contacts d'abord ; aucune identité existante.*

## 1. Diagnostic

| Constat | Source | Conséquence |
|---|---|---|
| Le PRD parle d'un coach (Medo) qui accompagne des **femmes actives** (B2C) et des **entreprises** (B2B), et dont la base de ~5 000 contacts est **segmentée à 0 %** | PRD §1, §10 | Le premier gain du produit est « savoir à qui parler, et quand » |
| L'interface actuelle est un CRM d'administration générique (template Studio Admin) : tableau de contacts, Kanban de vente | `ADR 002` | Rien n'exprime le coaching ni la double cible |
| Le backlog fait venir le Kanban (1.2, fait) avant l'import (1.3), la segmentation (1.4) et l'activité (1.5), alors que le Kanban n'a de sens qu'avec une vraie base dedans | `docs/TASKS.md` | Ordre à inverser pour livrer de la valeur dès l'import |
| Le design system est une proposition non validée, 5 questions sans réponse ; le nom du produit est « à définir » | `design-system.md` §0 | C'est l'objet de ce document |

**Ce qu'on garde :** auth, multi-tenant, schéma, contrat `POST /api/contacts`, tests d'isolation, Kanban et fiche contact (ils seront re-habillés, pas réécrits).

## 2. Orientation produit proposée

**Promesse (une phrase) :** *« Toutes vos relations au même endroit, pour savoir qui contacter aujourd'hui et pourquoi. »*

Trois principes, tous déduits du PRD :

1. **La base d'abord.** Le premier écran utile est l'import des 5 000 contacts, pas un tableau vide. Le premier « moment de valeur » : *« 5 012 contacts importés, 0 segmentés → créons vos premiers segments »*.
2. **Deux publics, un seul outil.** Chaque contact appartient à un public : **Particulière** (femme active, B2C) ou **Entreprise** (B2B, collaborateurs). Le même contact peut être rattaché à une organisation. Cela structure les segments, les futurs emails (Phase 3) et le suivi.
3. **L'accompagnement avant la vente.** Le fil d'activité (1.5) devient le cœur de la fiche : séances, notes, échanges. Le Kanban reste, mais le vocabulaire parle de **parcours d'accompagnement**, pas seulement d'entonnoir de vente.

### Ordre de livraison proposé pour la Phase 1

| # | Épic | Pourquoi maintenant |
|---|---|---|
| 1 | **1.3 Import / export** | Sans base réelle, tout le reste est du décor |
| 2 | **1.4 Segmentation** (étiquettes, filtres, recherche, **segments enregistrés**) | Répond directement au « 0 % segmenté » |
| 3 | **1.5 Fil d'activité** | Donne de la valeur à la fiche contact |
| 4 | **Re-habillage** (identité §3, vocabulaire §4) | Appliqué une fois sur des écrans qui contiennent de vraies données |

*Nouveautés à instruire par l'agent `architect` avant tout code (CLAUDE.md §11) : attribut de public (Particulière / Entreprise), organisation rattachée au contact, segments enregistrés. Rien n'est décidé ici.*

## 3. Trois directions d'identité

Chaque direction est complète. **Les noms sont des noms de travail**, non vérifiés (marque, domaine, INPI) : à contrôler avant tout choix.

### A — « Pin & terre cuite » *(direction déjà documentée)*
- **Nom de travail :** *Atelier BLM*
- **Ton :** chaleureux, sobre, carnet de travail soigné (Linear / Attio / Notion).
- **Couleurs :** vert-bleu profond (action), terre cuite (accent de marque), crème chaude (fond). Valeurs : `design-system.md` §2.
- **Typographie :** une serif douce pour les titres, une sans-serif lisible pour l'interface.
- **Convient si :** vous voulez poursuivre sans rien changer. Cohérent avec ce qui est déjà prévu ; le moins risqué.

### B — « Figue & sable »
- **Nom de travail :** *Éclosion*
- **Ton :** féminin sans cliché, bienveillant, tourné vers la révélation de talents (PRD §1).
- **Couleurs :** figue profonde (action), sable doré (accent), blanc cassé rosé (fond). Aucun dégradé, aucun violet-bleu générique.
- **Typographie :** serif à caractère pour les titres, grotesque humaniste pour le texte.
- **Convient si :** le public principal reste les femmes actives et que la marque doit se reconnaître d'un coup d'œil sur les réseaux sociaux (Phase 5).

### C — « Encre & laiton »
- **Nom de travail :** *Cabinet BLM*
- **Ton :** cabinet de conseil, crédible auprès des entreprises, plus sobre.
- **Couleurs :** encre (bleu-noir) pour l'action, laiton pour l'accent, gris chauds pour les neutres.
- **Typographie :** sans-serif unique, hiérarchie par la graisse.
- **Convient si :** le volet B2B (formation des collaborateurs) pèse autant que le B2C, ou si vous visez la revente à d'autres consultants.

> Les valeurs `oklch` précises des directions B et C seront calculées (contrastes WCAG vérifiés) **uniquement** pour la direction retenue, pour ne pas produire trois systèmes complets pour rien.

## 4. Vocabulaire — changements proposés

Le PRD §7 interdit tout terme concurrent : **ce tableau est une demande de modification du PRD**, à valider avant toute application.

| Aujourd'hui | Proposé | Raison |
|---|---|---|
| Parcours commercial | **Parcours** | Moins « vente », convient aussi à l'accompagnement |
| Prospect | inchangé | Terme clair et déjà validé |
| *(inexistant)* | **Public** : Particulière / Entreprise | Double cible du PRD |
| *(inexistant)* | **Segment** (filtre enregistré, ex. « Chaudes, jamais contactées ») | Répond au 0 % de segmentation |
| Étape, Étiquette, Activité, Origine, Score | inchangés | Déjà validés, pas de raison de les remettre en cause |

## 5. Ce que cela change dans le code (estimation, après validation)

- **Identité :** jetons de thème dans `globals.css`, polices (`src/lib/fonts.ts`), logo, textes de `app-config`. Aucun composant métier à réécrire.
- **Orientation :** réordonnancement du backlog ; trois évolutions de schéma à passer par `architect` puis `/migrate-db`.
- **Données de démo :** à remplacer par un jeu qui raconte l'histoire (base de 5 000 contacts non segmentée, deux publics).

## 6. Décisions attendues de Medo

1. **Direction d'identité** : A, B ou C (ou un mélange) ?
2. **Nom du produit** : un des noms de travail, ou une autre piste ?
3. **Ordre de livraison** (§2) : valide-t-elle 1.3 → 1.4 → 1.5 → re-habillage ?
4. **Double cible** : le public (Particulière / Entreprise) et l'organisation rattachée entrent-ils en Phase 1, ou plus tard ?
5. **Vocabulaire** (§4) : accepte-t-elle « Parcours », « Public » et « Segment » ?
6. **Marque blanche** (question 5 de `design-system.md`) : la couleur doit-elle être paramétrable par espace de travail ?

Après réponse : entrée de clôture au journal → mise à jour de `docs/PRD.md` (sur demande explicite), du design system et de `docs/TASKS.md` → `architect` pour les évolutions de schéma.
