# PRD — Phase 1 : Module CRM (gestion des contacts)

**Document complémentaire à :** `docs/phases/phase-1-spec-technique.md`
**Objectif de ce document :** décrire précisément le comportement attendu, les règles métier et l'expérience utilisateur, pour qu'un agent de code (vibecoding) n'ait pas à deviner ce qui n'est pas explicite.

---

## 1. Contexte et objectif produit

Medo est coach et entrepreneure, elle gère seule (ou avec 1-2 collaborateurs) l'ensemble de son activité commerciale : prospection, suivi de leads, vente de coaching et de formations. Aujourd'hui, sa base de ~5000 contacts email est éparpillée et non segmentée. Ce module doit devenir le point de vérité unique sur qui sont ses contacts, où ils en sont dans leur parcours, et comment ils ont interagi avec elle.

**Utilisateur cible de cette phase :** Medo elle-même, en tant qu'administratrice de son propre workspace (le multi-tenant existe en base de données mais il n'y a qu'un seul workspace actif pour l'instant).

## 2. Vocabulaire officiel de l'interface (à respecter strictement)

| Terme technique | Libellé dans l'interface |
|---|---|
| `contact` (type=prospect) | Prospect |
| `contact` (type=client) | Client |
| `contact` (type=eleve) | Élève |
| `pipeline_stage` | Étape |
| `tag` | Étiquette |
| `interaction` | Activité |
| `source` | Origine |
| `lead_score` | Score |

L'interface est intégralement en français. Ne jamais mélanger avec des termes anglais visibles par l'utilisateur (pas de "Pipeline" affiché tel quel, utiliser "Parcours commercial" ou "Étapes").

## 3. Parcours utilisateurs détaillés

### 3.1 Onboarding (première connexion)

1. Medo se connecte pour la première fois → un workspace est créé automatiquement à son nom
2. Le système crée automatiquement 5 étapes de pipeline par défaut, modifiables ensuite :
   `Nouveau` → `Contacté` → `Qualifié` → `Client` → `Élève actif`
3. Le système crée 3 étiquettes par défaut : `Chaud`, `Tiède`, `Froid`
4. Medo atterrit sur l'écran Liste de contacts, vide, avec un message d'invitation à importer ses contacts ou en créer un manuellement

**Règle :** les étapes et étiquettes par défaut sont éditables et supprimables — elles ne sont qu'un point de départ, pas une contrainte figée.

### 3.2 Import CSV des contacts existants

1. Medo clique sur "Importer des contacts" depuis l'écran Liste
2. Elle dépose un fichier CSV (export de Systeme.io ou autre)
3. **Étape de mapping** : l'interface affiche les colonnes détectées dans le CSV et demande à Medo de les associer aux champs du système (email obligatoire, prénom, nom, téléphone optionnels)
4. **Étape d'aperçu** : affichage des 5 premières lignes mappées, pour validation avant import définitif
5. Import effectif avec barre de progression si le fichier est volumineux (5000 lignes)
6. **Rapport de fin d'import** : nombre de contacts créés, nombre de doublons détectés et ignorés, nombre de lignes en erreur (email invalide ou manquant), avec possibilité de télécharger le détail des erreurs

**Règle de doublon (email identique dans le workspace) :** le contact existant n'est PAS écrasé automatiquement. Le système l'ignore et le compte dans "doublons ignorés" du rapport. La fusion manuelle de fiches est hors périmètre de cette phase.

**Règle de validation :** une ligne sans email valide (regex standard) est rejetée et listée dans le rapport d'erreurs, mais n'interrompt pas le reste de l'import.

**Origine par défaut à l'import :** tous les contacts importés via ce flux reçoivent automatiquement l'origine "Import manuel", horodatée à la date de l'import.

**Étape des contacts importés :** la première étape du parcours commercial (par ordre). Si le workspace n'a aucune étape, l'import est refusé avec un message explicite.

**Historique :** chaque contact importé reçoit une Activité « création du contact ».

### 3.3 Création manuelle d'un contact

1. Bouton "Nouveau contact" visible depuis la Liste et depuis le Parcours commercial (Kanban)
2. Formulaire minimal : email (obligatoire), prénom, nom, téléphone, type (Prospect par défaut), étape initiale (première étape du pipeline par défaut)
3. Si l'email existe déjà dans le workspace : le système empêche la création et propose un lien direct vers la fiche existante ("Ce contact existe déjà → Voir la fiche")
4. L'origine du contact est automatiquement « Saisie manuelle ». Si le workspace n'a aucune étape, la création est refusée avec un message invitant à en créer une

### 3.4 Écran Liste de contacts

- Tableau avec colonnes : Nom, Email, Type, Origine, Étape actuelle, Étiquettes, Date de création
- Barre de recherche : filtre en temps réel sur nom/email
- Filtres combinables : par Type, par Origine, par Étiquette, par Étape
- Tri par colonne (au minimum : date de création, nom)
- Clic sur une ligne → ouvre la fiche contact détaillée
- Case à cocher multi-sélection → actions groupées : ajouter une étiquette, changer l'étape, exporter la sélection

### 3.5 Écran Parcours commercial (vue Kanban)

- Une colonne par étape de pipeline, dans l'ordre configuré
- Chaque contact apparaît comme une carte (nom, origine, étiquettes visibles en petites pastilles de couleur)
- Glisser-déposer une carte d'une colonne à l'autre → met à jour l'étape du contact ET crée automatiquement une Activité de type "changement d'étape" dans son historique
- En-tête de chaque colonne : nombre de contacts dans cette étape
- Filtre disponible en haut de l'écran (par Type, Origine, Étiquette), identique à celui de la Liste

### 3.6 Écran Fiche contact détaillée

Organisée en deux zones :

**Zone gauche (informations) :**
- Coordonnées éditables en ligne (clic pour éditer, sans passer par un formulaire séparé)
- Type (Prospect / Client / Élève), modifiable via menu déroulant
- Étape actuelle, modifiable via menu déroulant
- Étiquettes : affichage sous forme de pastilles avec possibilité d'en ajouter/retirer via un sélecteur
- Origine (lecture seule — définie à la création, non modifiable manuellement)
- Score : nombre entier positif ou nul, saisi manuellement (aucun calcul automatique en Phase 1)
- Champ "Notes libres" en zone de texte, sauvegarde automatique

**Zone droite (fil d'activité) :**
- Liste chronologique inversée (plus récent en haut) de toutes les Activités liées au contact
- Chaque entrée affiche : icône selon le type, description, date/heure relative ("il y a 2 jours")
- Bouton "Ajouter une note" en haut du fil, qui crée une Activité de type "note" horodatée
- En Phase 1, les seules Activités possibles sont : création du contact, changement d'étape, note manuelle (les autres types comme "quiz complété" ou "RDV pris" apparaîtront visuellement dans ce même fil à partir de la Phase 2, sans changement de structure)

### 3.7 Suppression d'un contact

- Action disponible depuis la fiche contact uniquement (pas en masse depuis la Liste, pour éviter les suppressions accidentelles)
- Demande de confirmation explicite avant suppression définitive (pas de corbeille en Phase 1)

## 4. Règles métier — récapitulatif

| Règle | Comportement |
|---|---|
| Email en double à l'import | Ignoré, comptabilisé dans le rapport, contact existant non modifié |
| Email en double à la création manuelle | Bloqué, lien proposé vers la fiche existante |
| Email invalide | Ligne rejetée à l'import, champ bloqué à la création manuelle |
| Suppression d'une étiquette utilisée | Retirée de tous les contacts concernés, sans suppression des contacts eux-mêmes |
| Suppression d'une étape utilisée | Interdite tant que des contacts y sont rattachés (message d'erreur explicite demandant de déplacer les contacts au préalable) |
| Score de lead (Phase 1) | Champ manuel, non calculé automatiquement — le calcul automatique est hors périmètre de cette phase |

## 5. États d'interface à prévoir

- **Liste vide** (aucun contact) : message d'accueil + boutons "Importer" et "Créer un contact"
- **Colonne Kanban vide** : simple mention "Aucun contact à cette étape", pas de traitement spécial
- **Chargement** : squelettes de lignes/cartes plutôt qu'un simple spinner générique
- **Erreur d'import** : rapport clair (voir 3.2), jamais un blocage silencieux
- **Recherche sans résultat** : message explicite invitant à modifier les filtres

## 6. Critères d'acceptation (Phase 1)

- [ ] Import d'un fichier CSV de 5000 lignes réussi, avec rapport final cohérent (créés / doublons / erreurs)
- [ ] Un contact peut être créé, retrouvé par recherche, filtré par étiquette et par étape
- [ ] Le glisser-déposer dans le Parcours commercial met à jour l'étape ET génère une Activité visible dans le fil
- [ ] Impossible de créer deux contacts avec le même email dans un même workspace
- [ ] Impossible de supprimer une étape si des contacts y sont encore rattachés
- [ ] Toutes les actions de l'interface sont en français, avec le vocabulaire défini en section 2

## 7. Hors périmètre explicite (Phase 1)

- Fusion de fiches en double
- Calcul automatique du score de lead
- Corbeille / restauration après suppression
- Notifications ou rappels automatiques
- Toute intégration avec le quiz, les RDV ou l'email (viendra aux phases suivantes, via le contrat d'API déjà défini dans le document technique)

---

*À utiliser conjointement avec `docs/phases/phase-1-spec-technique.md` pour l'implémentation.*
