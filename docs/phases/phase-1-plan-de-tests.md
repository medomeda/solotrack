# Plan de tests — Phase 1 : CRM

**Statut :** plan de planification, aucun code de test écrit à ce stade.
**Sources :** `docs/phases/phase-1-prd.md` (§3 à §6), `docs/PRD.md` (§4, §7, §8), `docs/TASKS.md` (épics 1.1 à 1.6), `.claude/rules/testing.md`, `.claude/rules/security.md`, `.claude/rules/api-conventions.md`, `docs/adr/001-stack-auth-donnees.md`.
**Convention d'identifiants de cas :** `ISO-xx` (isolation), `F-xx` (fondations 1.6), `C-xx` (contacts 1.1), `K-xx` (Parcours commercial 1.2), `I-xx` (import/export 1.3), `S-xx` (segmentation 1.4), `A-xx` (fil d'activité 1.5), `V-xx` (vocabulaire et états), `E2E-xx` (parcours).
**Légende :** U = unitaire (Vitest), INT = intégration sur base PostgreSQL de test (Vitest), E2E = Playwright, M = manuel (Medo). Nominal = chemin nominal, Erreur = cas d'erreur ou limite.

---

## 1. Stratégie

| Niveau | Outil | Périmètre | Exemples |
|---|---|---|---|
| Unitaire | Vitest | Logique pure, sans base | Validation Zod (contact, étape, étiquette, note), normalisation des emails (casse, espaces), regex email, parsing CSV (séparateur, guillemets, BOM, accents), mapping de colonnes, calcul du rapport d'import, tri/ordre des étapes |
| Intégration | Vitest + PostgreSQL de test (Docker) | Services et Server Actions avec vraie base | Filtre `workspaceId`, unicité email par workspace, création d'Activité, suppression d'étiquette/étape, import en masse, `POST /api/contacts`, rôles |
| Isolation | Vitest + PostgreSQL de test | Deux workspaces A et B, un membre de chacun, tests croisés sur toutes les opérations (§2) | Matrice §2 ; rejouée à l'identique quand le RLS sera ajouté (ADR 001) |
| E2E | Playwright | Parcours utilisateur critiques (§5) | Inscription, onboarding, import, glisser-déposer, suppression |
| Manuel | Medo | Conditions réelles : vrais 5000 contacts | Rapport d'import cohérent, ressenti de performance, lisibilité du vocabulaire, glisser-déposer au doigt/souris |

Principes :
- Chaque Server Action est testée dans l'ordre imposé par `security.md` : session absente, puis Zod invalide, puis ownership/workspace, puis nominal.
- La base de test est réinitialisée entre fichiers de tests (jamais de données partagées entre cas). Aucune donnée personnelle réelle dans les fixtures automatisées.
- Les données réelles de Medo (5000 contacts) ne sont **jamais** versées dans le dépôt : elles servent uniquement à la validation manuelle (§4.4).
- Ce qui n'est pas automatisable est signalé dans la table de traçabilité (§7).

---

## 2. Matrice d'isolation inter-workspace (risque n°1)

**Jeu de départ commun :** workspaces A et B ; membres : `adminA`, `editeurA`, `lectureA`, `adminB`. Chaque workspace contient des contacts, étapes, étiquettes, Activités et notes propres, avec des emails volontairement identiques dans les deux workspaces pour au moins un contact (l'unicité est par workspace, pas globale).

**Résultat attendu pour tout accès croisé :** réponse « Introuvable » (code `NOT_FOUND`), **identique** (même message, même forme) à celle d'une ressource qui n'existe pas ; aucune donnée de l'autre workspace dans la réponse, ni dans les messages d'erreur ; aucune modification en base (vérifiée par relecture directe).

| ID | Opération | Test (acteur : `adminA` sauf mention) | Résultat attendu |
|---|---|---|---|
| ISO-01 | Lire une fiche | Lire l'identifiant d'un contact de B | « Introuvable », identique à un identifiant inexistant |
| ISO-02 | Lister | Lister les contacts de A | Seuls les contacts de A ; 0 contact de B (comparer les compteurs) |
| ISO-03 | Rechercher | Rechercher l'email/nom d'un contact qui n'existe que dans B | 0 résultat ; l'état « aucun résultat » s'affiche, pas de fuite |
| ISO-04 | Filtrer | Filtrer par étiquette/étape/origine/type appartenant à B (identifiant de B passé en paramètre) | « Introuvable » ou liste vide, jamais de contact de B |
| ISO-05 | Modifier | Modifier (coordonnées, type, notes libres) un contact de B | « Introuvable » ; contact de B inchangé |
| ISO-06 | Supprimer | Supprimer un contact de B | « Introuvable » ; contact de B toujours présent |
| ISO-07 | Déplacer d'étape | Déplacer un contact de A vers une étape de B ; déplacer un contact de B vers une étape de A | « Introuvable » dans les deux cas ; aucune Activité créée |
| ISO-08 | Lier une étiquette | Lier une étiquette de B à un contact de A ; lier une étiquette de A à un contact de B | « Introuvable » ; aucune liaison créée (vérif. table de liaison) |
| ISO-09 | Actions groupées | Sélection mixte (identifiants de A et de B) pour « ajouter une étiquette » / « changer l'étape » | Seuls les contacts de A traités, ou rejet complet ; aucun contact de B touché (décision à confirmer, §9) |
| ISO-10 | Ajouter une note | Ajouter une note sur un contact de B | « Introuvable » ; aucune Activité créée |
| ISO-11 | Lire le fil | Lire les Activités d'un contact de B | « Introuvable » |
| ISO-12 | Étapes | Renommer, réordonner, supprimer une étape de B ; lister les étapes | « Introuvable » ; liste limitée à A |
| ISO-13 | Étiquettes | Renommer/supprimer une étiquette de B ; lister | « Introuvable » ; liste limitée à A |
| ISO-14 | Importer | Importer un CSV dont les emails existent dans B | Les contacts sont créés dans A, **sans** être comptés comme doublons et sans toucher à B |
| ISO-15 | Importer (unicité) | Importer dans A un email déjà dans A et dans B | Doublon uniquement vis-à-vis de A |
| ISO-16 | Exporter | Exporter « tout » et une sélection contenant un identifiant de B | CSV limité à A ; identifiant de B ignoré ou rejet |
| ISO-17 | `POST /api/contacts` | Créer/mettre à jour par email avec la clé/session de A, email existant seulement dans B | Création dans A (upsert par email limité à A) ; contact de B inchangé |
| ISO-18 | `POST /api/contacts` (workspace forcé) | Fournir un identifiant de workspace de B dans le corps/en-tête | Ignoré ou rejeté ; le workspace vient toujours de l'authentification, jamais de l'entrée |
| ISO-19 | Création | Créer un contact avec le même email que dans B | Autorisé (unicité par workspace) ; pas de lien « Voir la fiche » vers B |
| ISO-20 | Doublon manuel | Créer dans A un email existant dans A | Bloqué ; le lien « Voir la fiche » pointe vers la fiche de A uniquement |
| ISO-21 | Suppression en cascade | Supprimer une étiquette de A utilisée par A | Aucun contact de B ni liaison de B affectés |
| ISO-22 | Statistiques | Compteurs de colonnes Kanban, totaux de la Liste | Calculés sur A seulement |
| ISO-23 | Session absente / invalide | Appeler chaque action sans session, puis avec session expirée | `UNAUTHORIZED`, aucun effet |
| ISO-24 | Membre retiré | Membre retiré du workspace A tente ensuite une lecture | Refus (fail secure) |
| ISO-25 | Création auto | Deux premiers comptes créés | Chaque workspace a ses propres 5 étapes et 3 étiquettes ; aucune étape/étiquette partagée |

**Rôles (dans le même workspace A) :**

| ID | Opération | `adminA` | `editeurA` | `lectureA` |
|---|---|---|---|---|
| ISO-30 | Lire / lister / rechercher / exporter | OK | OK | OK (lecture) |
| ISO-31 | Créer un contact (manuel, import, `POST /api/contacts`) | OK | OK | Refus `FORBIDDEN`, aucune écriture |
| ISO-32 | Modifier contact, type, étape, notes libres | OK | OK | Refus, aucune écriture |
| ISO-33 | Glisser-déposer / changer l'étape / action groupée | OK | OK | Refus, aucune Activité créée |
| ISO-34 | Lier/retirer étiquette, ajouter une note | OK | OK | Refus |
| ISO-35 | Supprimer un contact | OK | À confirmer (§9) | Refus |
| ISO-36 | Gérer étapes et étiquettes (créer, renommer, supprimer) | OK | À confirmer (§9) | Refus |
| ISO-37 | Importer | OK | À confirmer (§9) | Refus |

Le lecteur voit aussi l'interface correspondante (boutons d'écriture masqués ou désactivés) : test E2E complémentaire `E2E-09`. Le refus côté serveur reste la vraie barrière (le test UI ne la remplace pas).

---

## 3. Plan par épic

### 3.1 Épic 1.6 — Fondations techniques

| ID | Cas de test | Type | Nominal / Erreur | Règle PRD |
|---|---|---|---|---|
| F-01 | Création de compte avec email valide et mot de passe valide | E2E + INT | Nominal | Épic 1.6 auth |
| F-02 | Création de compte : email invalide, mot de passe trop court, email déjà utilisé | U + E2E | Erreur | Messages génériques (`security.md` §3) |
| F-03 | Connexion correcte, puis déconnexion (session détruite, retour sur la page de connexion) | E2E | Nominal | `testing.md` n°1 |
| F-04 | Connexion avec mauvais mot de passe / email inconnu : même message générique | INT + E2E | Erreur | `security.md` §3 |
| F-05 | Utilisateur non connecté sur `/dashboard` et sur chaque route protégée : redirection vers connexion | E2E | Erreur | `testing.md` n°4 |
| F-06 | Première connexion : un workspace est créé, le compte en est admin | INT | Nominal | Onboarding §3.1 |
| F-07 | Seconde connexion : aucun second workspace créé (idempotence) | INT | Erreur | Onboarding §3.1 |
| F-08 | Création du workspace : exactement 5 étapes dans l'ordre `Nouveau, Contacté, Qualifié, Client, Élève actif` | INT | Nominal | Onboarding §3.1 |
| F-09 | Création du workspace : exactement 3 étiquettes `Chaud, Tiède, Froid` | INT | Nominal | Onboarding §3.1 |
| F-10 | Échec en milieu d'initialisation (injection d'erreur) : aucun workspace à moitié créé (transaction) | INT | Erreur | Fail secure |
| F-11 | Étapes et étiquettes par défaut modifiables et supprimables (renommer, supprimer étiquette) | INT | Nominal | Règle §3.1 « éditables » |
| F-12 | Atterrissage sur la Liste vide avec les boutons « Importer » et « Créer un contact » | E2E | Nominal | §3.1 point 4, §5 |
| F-13 | Suite d'isolation complète (§2) verte | INT | Nominal + Erreur | Épic 1.6, `PRD.md` §4 et §8 |
| F-14 | Revue statique : aucune requête sur donnée métier sans `workspaceId` (parcours de tout le code d'accès aux données, ou test qui échoue si une table métier est lue hors helper) | INT / revue qa | Erreur | `PRD.md` §8 |
| F-15 | `POST /api/contacts` : création (email nouveau) | INT | Nominal | Contrat inter-phases |
| F-16 | `POST /api/contacts` : même email deux fois = mise à jour, un seul contact, pas d'écrasement non voulu des champs absents du corps (à confirmer §9) | INT | Nominal | Upsert par email |
| F-17 | `POST /api/contacts` : email invalide, corps vide, JSON malformé, mauvaise méthode (405), sans authentification (401) | INT | Erreur | `security.md` §6 |
| F-18 | `POST /api/contacts` : retourne le format `Result` (succès/erreur), jamais de trace interne | INT | Erreur | `api-conventions.md` |
| F-19 | Rate limiting actif sur les routes d'authentification (N tentatives rapides = refus) | INT | Erreur | `security.md` §6 (seuil à fixer, §9) |
| F-20 | Identifiants au format UUID (contacts, étapes, étiquettes, workspaces) | U + INT | Nominal | ADR 001 point 2 |
| F-21 | Aucun secret en dur, `.env.example` à jour, aucune variable `NEXT_PUBLIC_*` sensible | Revue qa | Nominal | `security.md` §4 |

### 3.2 Épic 1.1 — Gestion des contacts

| ID | Cas de test | Type | Nominal / Erreur | Règle PRD |
|---|---|---|---|---|
| C-01 | Création manuelle avec tous les champs ; type par défaut Prospect ; étape par défaut = première étape | INT + E2E | Nominal | §3.3 |
| C-02 | Création avec email seul (prénom, nom, téléphone vides) | U + INT | Nominal | §3.3 « minimal » |
| C-03 | Email vide, email sans `@`, `a@b`, avec espace interne, double `@` : champ bloqué, aucun contact créé | U + E2E | Erreur | §4 « Email invalide » |
| C-04 | Email avec majuscules et espaces autour : accepté et normalisé (minuscules, rogné) | U | Nominal | À confirmer (§9) |
| C-05 | Email déjà présent dans le workspace : création bloquée + lien « Voir la fiche » vers la fiche existante | INT + E2E | Erreur | §3.3, §4, critère §6 n°4 |
| C-06 | Même email avec une casse différente (`A@x.fr` vs `a@x.fr`) : traité comme doublon | U + INT | Erreur | Critère §6 n°4 (à confirmer §9) |
| C-07 | Deux créations simultanées du même email (concurrence) : un seul contact, l'autre refusée proprement | INT | Erreur | Critère §6 n°4 (contrainte d'unicité en base) |
| C-08 | Création : une Activité « création du contact » est ajoutée | INT | Nominal | §3.6, `PRD.md` §8 |
| C-09 | Origine à la création manuelle : valeur définie et non modifiable ensuite | INT | Nominal | §3.6 (valeur exacte à confirmer §9) |
| C-10 | Bouton « Nouveau contact » visible depuis la Liste et depuis le Parcours commercial | E2E | Nominal | §3.3 |
| C-11 | Fiche : modification en ligne d'un champ (prénom, nom, email, téléphone) sans formulaire séparé | E2E | Nominal | §3.6 |
| C-12 | Modification en ligne : email invalide refusé, valeur précédente restaurée ; email déjà pris refusé avec message | U + E2E | Erreur | §4 |
| C-13 | Changer le type via menu déroulant (Prospect / Client / Élève) | INT + E2E | Nominal | §3.6 |
| C-14 | Changer l'étape via menu déroulant depuis la fiche : étape mise à jour **et** Activité de changement d'étape | INT + E2E | Nominal | `PRD.md` §8 |
| C-15 | Origine en lecture seule : aucun champ modifiable dans l'interface ; tentative d'écriture directe via l'action serveur refusée | E2E + INT | Erreur | §3.6 |
| C-16 | Notes libres : sauvegarde automatique après saisie (sans clic), conservées après rechargement | E2E | Nominal | §3.6 |
| C-17 | Notes libres : échec de sauvegarde (serveur en erreur) = message visible, pas de perte silencieuse | E2E | Erreur | §5 « jamais un blocage silencieux » |
| C-18 | Suppression : demande de confirmation explicite (dialogue), annulation = rien supprimé | E2E | Erreur | §3.7 |
| C-19 | Suppression confirmée : contact supprimé définitivement, ses liaisons d'étiquettes et ses Activités supprimées, aucun orphelin | INT + E2E | Nominal | §3.7 |
| C-20 | Pas d'action de suppression en masse dans la Liste (ni bouton, ni action serveur groupée) | E2E + INT | Erreur | §3.7 |
| C-21 | Suppression : aucun `confirm()` natif utilisé | E2E (aucun dialogue navigateur déclenché) | Erreur | `code-style.md` |
| C-22 | Après suppression, l'email redevient disponible pour une nouvelle création | INT | Nominal | §3.7 (pas de corbeille) |
| C-23 | Ouverture d'une fiche par identifiant inexistant : page « Introuvable » en français, pas de trace | E2E | Erreur | `security.md` §3 |
| C-24 | Champs très longs / caractères spéciaux / balises HTML dans nom et notes : stockés tels quels, affichés échappés | U + E2E | Erreur | `security.md` §7 |
| C-25 | Accents et caractères non latins dans prénom/nom conservés à l'identique | U + INT | Nominal | Contacts francophones |

### 3.3 Épic 1.2 — Parcours commercial (Kanban)

| ID | Cas de test | Type | Nominal / Erreur | Règle PRD |
|---|---|---|---|---|
| K-01 | Une colonne par étape, dans l'ordre configuré ; titre de page « Parcours commercial » | E2E | Nominal | §3.5, §2 |
| K-02 | Carte : nom, origine, pastilles d'étiquettes colorées | E2E | Nominal | §3.5 |
| K-03 | Compteur d'en-tête de colonne exact (et mis à jour après un déplacement) | INT + E2E | Nominal | §3.5 |
| K-04 | Colonne vide : mention « Aucun contact à cette étape » | E2E | Nominal | §5 |
| K-05 | Glisser-déposer d'une colonne à une autre : l'étape du contact change | E2E + INT | Nominal | Critère §6 n°3 |
| K-06 | Glisser-déposer : une Activité « changement d'étape » (ancienne, nouvelle étape) est visible dans le fil de la fiche | E2E + INT | Nominal | Critère §6 n°3, fin d'épic |
| K-07 | Dépôt dans la même colonne : aucun changement, aucune Activité | INT + E2E | Erreur | Éviter le bruit dans le fil |
| K-08 | Échec serveur pendant le déplacement : la carte revient dans la colonne d'origine, message d'erreur, aucune Activité partielle | E2E + INT | Erreur | §5 |
| K-09 | Étape cible supprimée entre-temps (autre onglet) : refus propre | INT | Erreur | Intégrité |
| K-10 | Deux déplacements rapides successifs du même contact : état final cohérent, 2 Activités dans l'ordre | INT | Erreur | Concurrence |
| K-11 | Lecture seule : glisser-déposer impossible (UI) et refusé (serveur) | E2E + INT | Erreur | Rôles |
| K-12 | Filtres Type / Origine / Étiquette du Kanban identiques à ceux de la Liste (mêmes résultats pour mêmes critères) | INT + E2E | Nominal | §3.5 |
| K-13 | Gestion des étapes : créer, renommer, changer la couleur | INT + E2E | Nominal | Backlog 1.2 |
| K-14 | Réordonner les étapes : l'ordre se reflète dans le Kanban et dans le menu déroulant de la fiche | INT + E2E | Nominal | Backlog 1.2 |
| K-15 | Nom d'étape vide ou trop long refusé | U | Erreur | Validation Zod |
| K-16 | Suppression d'une étape sans contact : réussie | INT + E2E | Nominal | §4 |
| K-17 | Suppression d'une étape avec au moins 1 contact : refusée, message explicite demandant de déplacer les contacts ; étape et contacts intacts | INT + E2E | Erreur | §4, critère §6 n°5 |
| K-18 | Après avoir déplacé tous les contacts, la suppression devient possible | INT | Nominal | §4 |
| K-19 | Suppression de la dernière étape restante (cas limite) | INT | Erreur | À confirmer (§9) |
| K-20 | Kanban avec beaucoup de cartes dans une colonne (ex. 4200 après import) : l'écran reste utilisable | M | Erreur | À préciser (§9) |
| K-21 | Alternative sans souris au glisser-déposer (clavier) | E2E | Nominal | Accessibilité (à confirmer §9) |

### 3.4 Épic 1.3 — Import / export

Le détail du jeu de données et des nombres attendus est en §4.

| ID | Cas de test | Type | Nominal / Erreur | Règle PRD |
|---|---|---|---|---|
| I-01 | Dépôt d'un CSV valide : colonnes détectées affichées | E2E | Nominal | §3.2 point 3 |
| I-02 | Fichier non CSV (image, PDF), fichier vide, fichier avec en-têtes seulement : message clair, aucun import | U + E2E | Erreur | §5 |
| I-03 | Mapping : email obligatoire — impossible de poursuivre sans colonne associée à l'email | U + E2E | Erreur | §3.2 |
| I-04 | Mapping : prénom, nom, téléphone optionnels, peuvent rester non associés | U + E2E | Nominal | §3.2 |
| I-05 | Colonnes dans un ordre différent / noms d'en-têtes différents : mapping manuel donne le même résultat | U | Nominal | §3.2 |
| I-06 | Séparateur point-virgule et virgule détectés ; guillemets et retours à la ligne dans un champ | U | Nominal | Exports Systeme.io |
| I-07 | Encodage : accents conservés (UTF-8, avec et sans BOM) | U | Nominal | Contacts francophones |
| I-08 | Aperçu : exactement les 5 premières lignes mappées, aucune écriture en base à ce stade | E2E + INT | Nominal | §3.2 point 4 |
| I-09 | Abandon à l'aperçu : aucun contact créé | INT + E2E | Erreur | §3.2 |
| I-10 | Import de 5000 lignes : barre de progression affichée et qui avance | E2E + M | Nominal | §3.2 point 5 |
| I-11 | Rapport : nombres créés / doublons ignorés / erreurs conformes aux attendus de §4 | INT + E2E | Nominal | Critère §6 n°1 |
| I-12 | Rapport : créés + doublons + erreurs = nombre de lignes de données du fichier | U + INT | Nominal | Cohérence du rapport |
| I-13 | Doublon avec la base existante : contact existant **non modifié** (aucun champ, aucune origine, aucune date) | INT | Erreur | §3.2, §4 |
| I-14 | Doublon interne au fichier : première occurrence créée, suivantes ignorées | U + INT | Erreur | §4 (règle de la « première » à confirmer §9) |
| I-15 | Email invalide ou manquant : ligne rejetée, import des autres lignes poursuivi | U + INT | Erreur | §3.2 règle de validation |
| I-16 | Détail des erreurs téléchargeable : une ligne par erreur avec numéro de ligne dans le fichier d'origine, valeur fautive, motif en français | INT + E2E | Nominal | §3.2 point 6 |
| I-17 | Origine « Import manuel » et date de l'import sur tous les contacts créés (même horodatage ou même intervalle) | INT | Nominal | §3.2 |
| I-18 | Une Activité « création du contact » par contact importé | INT | Nominal | `PRD.md` §8 (à confirmer §9) |
| I-19 | Interruption en cours d'import (fermeture d'onglet, erreur serveur) : pas de blocage silencieux ; état final connu (soit rien, soit lots complets) et rapporté | INT | Erreur | §5 |
| I-20 | Rejeu du même fichier : 0 créé, tous ignorés (§4.3) | INT + M | Erreur | Idempotence |
| I-21 | Import par un rôle lecture seule | INT | Erreur | Rôles |
| I-22 | Fichier volumineux au-delà de 5000 lignes ou taille maximale | INT | Erreur | Limite à fixer (§9) |
| I-23 | Export de la sélection : seuls les contacts sélectionnés, colonnes attendues, accents conservés, ouverture correcte dans un tableur | INT + M | Nominal | Backlog 1.3 |
| I-24 | Export avec filtres actifs : reflète les filtres | INT | Nominal | Backlog 1.3 |
| I-25 | Export avec sélection vide : bouton inactif ou message | E2E | Erreur | §5 |
| I-26 | Export : cellules commençant par `=`, `+`, `-`, `@` neutralisées (injection de formule) | U | Erreur | Sécurité des exports |
| I-27 | Export de plus de N lignes | INT | Erreur | Seuil non défini (§9) |

### 3.5 Épic 1.4 — Segmentation

| ID | Cas de test | Type | Nominal / Erreur | Règle PRD |
|---|---|---|---|---|
| S-01 | Recherche temps réel sur nom : résultat qui se met à jour pendant la frappe | E2E | Nominal | §3.4 |
| S-02 | Recherche sur email, insensible à la casse et aux espaces autour | U + INT | Nominal | §3.4 |
| S-03 | Recherche avec accents (`Hélène` retrouvée par `helene` ?) | INT | Nominal | À confirmer (§9) |
| S-04 | Recherche : caractères spéciaux (`%`, `_`, `'`, `\`) traités comme du texte, aucune erreur | INT | Erreur | `security.md` §2 |
| S-05 | Recherche sans résultat : message explicite invitant à modifier les filtres | E2E | Erreur | §5 |
| S-06 | Recherche vide : liste complète | E2E | Nominal | §3.4 |
| S-07 | Filtre simple par Type, par Origine, par Étiquette, par Étape | INT + E2E | Nominal | Critère §6 n°2 |
| S-08 | Filtres combinés (ET logique entre critères) : Type + Étiquette + Étape + Origine | INT + E2E | Nominal | §3.4 |
| S-09 | Recherche combinée avec filtres | INT | Nominal | §3.4 |
| S-10 | Filtres + tri conservés lors de l'ouverture d'une fiche puis du retour (à confirmer §9) | E2E | Nominal | Expérience |
| S-11 | Tri par date de création (croissant, décroissant) et par nom, stable et correct avec accents | INT + E2E | Nominal | §3.4 |
| S-12 | Segment type : « Prospects, étiquette Chaud, origine Import manuel, créés il y a moins d'un mois » isolé en quelques clics | E2E + M | Nominal | Fin d'épic 1.4 (filtre par date : voir §9) |
| S-13 | Pagination ou défilement de la Liste avec 4200+ lignes : toutes accessibles, total exact | INT + M | Nominal | Volume réel |
| S-14 | Créer une étiquette (nom, couleur) | INT + E2E | Nominal | Backlog 1.4 |
| S-15 | Nom d'étiquette vide, trop long ; doublon de nom (casse différente) | U + INT | Erreur | À confirmer (§9) |
| S-16 | Ajouter/retirer une étiquette depuis la fiche (pastilles) | E2E + INT | Nominal | §3.6 |
| S-17 | Ajouter deux fois la même étiquette au même contact : une seule liaison, pas d'erreur bloquante | INT | Erreur | Intégrité |
| S-18 | Ajout/retrait d'étiquette crée une Activité sur le contact | INT | Nominal | `PRD.md` §8 (type d'Activité à confirmer §9) |
| S-19 | Suppression d'une étiquette utilisée : retirée de tous les contacts concernés, contacts conservés | INT + E2E | Nominal | §4 |
| S-20 | Suppression d'une étiquette utilisée : confirmation demandée avant suppression | E2E | Erreur | Cohérence avec `code-style.md` |
| S-21 | Sélection multiple (cases à cocher), sélection de toute la page, désélection | E2E | Nominal | §3.4 |
| S-22 | Action groupée « ajouter une étiquette » sur 3 contacts dont 1 la possède déjà : 3 contacts étiquetés, pas de doublon de liaison | INT + E2E | Nominal | §3.4 |
| S-23 | Action groupée « changer l'étape » : étape changée pour tous ; une Activité par contact | INT + E2E | Nominal | `PRD.md` §8 |
| S-24 | Action groupée sans sélection ou avec rôle lecture seule | E2E + INT | Erreur | Rôles |
| S-25 | Action groupée sur grand volume (ex. toute une page de 100 contacts) : atomique (tout ou rien) | INT | Erreur | Transaction |
| S-26 | Exporter la sélection depuis les actions groupées (lien avec I-23) | E2E | Nominal | §3.4 |

### 3.6 Épic 1.5 — Fil d'activité

| ID | Cas de test | Type | Nominal / Erreur | Règle PRD |
|---|---|---|---|---|
| A-01 | Fil en ordre chronologique inversé (plus récent en haut) | INT + E2E | Nominal | §3.6 |
| A-02 | Fil d'un contact neuf : une entrée « création du contact » | E2E | Nominal | Fin d'épic 1.5 |
| A-03 | Après un changement d'étape : entrée « changement d'étape » en haut | E2E | Nominal | Fin d'épic 1.5 |
| A-04 | Fil affiche les trois types Phase 1 (création, changement d'étape, note) avec icône distincte par type | E2E | Nominal | §3.6 |
| A-05 | Date relative en français (« il y a 2 jours »), avec horloge figée dans le test : à l'instant, minutes, heures, jours, mois | U | Nominal | §3.6 |
| A-06 | Date relative : date dans le futur (décalage d'horloge) ou invalide : pas de plantage | U | Erreur | Robustesse |
| A-07 | Ajouter une note : une Activité « note » horodatée apparaît en haut sans rechargement | E2E + INT | Nominal | §3.6 |
| A-08 | Note vide ou composée d'espaces : refusée | U + E2E | Erreur | Validation Zod |
| A-09 | Note très longue / contenant du HTML : échappée à l'affichage | U + E2E | Erreur | `security.md` §7 |
| A-10 | Note ajoutée par un rôle lecture seule : refusée | INT | Erreur | Rôles |
| A-11 | Les Activités sont immuables depuis l'interface (ni modifier ni supprimer en Phase 1) | E2E + INT | Erreur | Traçabilité (à confirmer §9) |
| A-12 | Structure extensible : une Activité avec un type futur (« quiz complété ») et un `metadata` JSON arbitraire est enregistrée et affichée sans erreur ni changement de schéma | INT + E2E | Nominal | Backlog 1.5 |
| A-13 | `metadata` invalide (non JSON) refusé ; type inconnu affiché avec icône par défaut | U | Erreur | Robustesse |
| A-14 | Fil volumineux (ex. 200 Activités sur un contact) : affichage correct | INT | Nominal | Robustesse |
| A-15 | Chaque action sur un contact (création, étape, étiquette, note) produit exactement une Activité (test transversal sur toutes les actions listées en §2) | INT | Nominal | `PRD.md` §8 |
| A-16 | Aucune Activité créée quand l'action est refusée (isolation, rôle, validation) | INT | Erreur | Cohérence |

---

## 4. Jeu de données d'import

### 4.1 Fichier de référence `contacts-5000.csv` (à générer par script, jamais saisi à la main)

**État initial de la base de test :** workspace A contenant déjà **200 contacts** (emails `existant-0001@…` à `existant-0200@…`), avec des valeurs de prénom, nom, origine, étape et date de création connues, afin de prouver qu'ils ne sont pas modifiés. Workspace B contenant 100 contacts dont des emails présents dans le fichier (ne doivent jamais être comptés comme doublons de A).

**Fichier :** 1 ligne d'en-tête + **5000 lignes de données** (UTF-8). Composition :

| Lot | Lignes | Description | Résultat attendu |
|---|---|---|---|
| L1 | 3 800 | Emails valides, uniques, nouveaux, formatés proprement, noms avec accents sur environ 300 d'entre elles (`Hélène`, `François`, `Zoë`, `Müller`, `N'Diaye`, noms composés avec tiret) | Créés |
| L2 | 400 | Emails valides, nouveaux, avec **majuscules et/ou espaces** autour (`  Marie.DUPONT@Example.COM `) ; adresses distinctes des autres lots une fois normalisées | Créés (emails stockés normalisés si la règle §9 est confirmée) |
| L3 | 200 | Doublons **avec la base existante** : 150 identiques, 50 avec casse ou espaces différents (`EXISTANT-0007@…`) ; noms/prénoms du fichier volontairement différents de ceux de la base | Doublons ignorés ; contacts existants inchangés |
| L4 | 300 | Doublons **internes au fichier** : 200 répètent à l'identique un email du lot L1/L2 déjà vu plus haut, 100 le répètent avec casse/espaces différents | Doublons ignorés (la première occurrence est celle créée) |
| L5 | 300 | Lignes en erreur : 100 email vide, 80 sans `@`, 40 sans domaine (`a@b`), 40 avec espace interne (`jean dupont@x.fr`), 40 avec double `@` | Erreurs, avec numéro de ligne et motif |

Total : 3 800 + 400 + 200 + 300 + 300 = **5 000** lignes de données.

Contraintes de construction :
- Au moins 150 lignes avec prénom, nom ou téléphone vides (lignes valides quand même).
- Au moins 100 lignes avec guillemets, virgules ou retour à la ligne dans un champ.
- Lignes d'erreur et doublons répartis dans tout le fichier (pas regroupés en fin), y compris la première et la dernière ligne de données.
- Aucune ligne ne cumule deux motifs (une ligne invalide n'est jamais aussi un doublon), pour que les nombres attendus restent sans ambiguïté.
- Aucune adresse réelle : domaines réservés (`example.com`, `example.org`, `example.net`).

### 4.2 Nombres attendus du rapport (premier import dans le workspace A)

| Indicateur | Valeur attendue | Détail |
|---|---|---|
| Créés | **4 200** | L1 + L2 |
| Doublons ignorés | **500** | 200 (base) + 300 (internes) |
| Erreurs | **300** | L5 |
| Somme | **5 000** | égale au nombre de lignes de données |
| Contacts dans le workspace A après import | **4 400** | 200 existants + 4 200 créés |
| Activités « création du contact » ajoutées | **4 200** (si confirmé, §9) | 0 pour les doublons et erreurs |
| Contacts de A avec origine « Import manuel » parmi les nouveaux | 4 200 | Les 200 existants gardent leur origine |
| Contacts du workspace B | 100, inchangés | Isolation |
| Lignes du fichier d'erreurs téléchargé | 300 | Numéros de ligne cohérents avec le fichier |

Remarque : si Medo souhaite un rapport qui distingue « doublons dans la base » et « doublons dans le fichier », les valeurs 200 et 300 sont déjà prévues (§9).

### 4.3 Idempotence : import rejoué deux fois

| Étape | Créés | Doublons ignorés | Erreurs | Total en base (A) |
|---|---|---|---|---|
| Premier import | 4 200 | 500 | 300 | 4 400 |
| Second import du même fichier | **0** | **4 700** (4 400 ignorés + 300 doublons internes) | 300 | **4 400** |
| Troisième import | 0 | 4 700 | 300 | 4 400 |

Vérifications du rejeu : aucune nouvelle Activité, aucune date de création ni origine modifiée, aucune étiquette ni étape modifiée, même contenu du fichier d'erreurs que le premier import. Les 4 400 contacts valides sont désormais tous des doublons ; les 300 doublons internes restent des doublons ; les 300 erreurs restent des erreurs, soit 4 400 + 300 = 4 700 ignorés et 300 erreurs, soit 5 000.

### 4.4 Variantes du fichier

| Variante | Objectif | Attendu |
|---|---|---|
| V1 — Séparateur `;` | Export tableur français | Mêmes nombres que §4.2 |
| V2 — Colonnes dans un autre ordre, en-têtes renommés (`Courriel`, `Prénom`, `Nom de famille`, `Tél.`) | Mapping manuel | Mêmes nombres que §4.2 une fois mappé |
| V3 — UTF-8 avec BOM, fins de ligne Windows (CRLF) | Exports Windows/Excel | Mêmes nombres, aucun caractère parasite sur le premier en-tête |
| V4 — Encodage Windows-1252 | Vieux exports | Comportement à décider (§9) |
| V5 — 20 lignes (petit fichier) | Barre de progression non nécessaire | Rapport identique en structure |
| V6 — Fichier d'une seule ligne d'en-tête / vide | Cas limite | Message clair, aucun import |
| V7 — Fichier réel de Medo (5000 contacts) | Validation manuelle | Rapport cohérent : créés + doublons + erreurs = lignes du fichier ; erreurs relues et plausibles |

### 4.5 Performance (à fixer avec Medo)

Aucun seuil n'est défini dans le PRD : **aucun chiffre n'est inventé ici**. Ce qui sera mesuré et consigné pour décision :

| Mesure | Méthode | Seuil |
|---|---|---|
| Durée totale de l'import de 5000 lignes | Chronométrage automatisé (INT) et manuel (M) | À fixer avec Medo |
| Réactivité de l'interface pendant l'import (onglet utilisable, barre de progression qui avance) | E2E + M | Qualitatif, à valider par Medo |
| Temps d'affichage de la Liste avec 4 400 contacts, de la recherche et d'un filtre | INT + M | À fixer avec Medo |
| Temps d'affichage du Kanban avec 4 400 contacts répartis sur 5 étapes | M | À fixer avec Medo |
| Durée de l'export de 4 400 contacts | INT | À fixer avec Medo |
| Absence d'expiration (timeout) serveur sur l'import | INT | Aucun échec sur 5000 lignes |

Les mesures seront relevées sur l'environnement de test, puis sur l'environnement final par Medo ; un test de non-régression de performance ne sera ajouté qu'une fois le seuil validé.

---

## 5. Parcours E2E critiques (par priorité)

| Priorité | ID | Parcours | Étapes vérifiées |
|---|---|---|---|
| 1 | E2E-01 | Protection des routes | Non connecté : `/dashboard`, la Liste, le Parcours commercial, une fiche, `/api/contacts` refusés (redirection ou 401) ; connecté : accès |
| 2 | E2E-02 | Inscription, connexion, déconnexion | Création de compte, déconnexion, reconnexion, erreur générique en cas de mauvais mot de passe |
| 3 | E2E-03 | Onboarding | Après la première connexion : workspace créé, 5 étapes dans l'ordre, 3 étiquettes `Chaud`, `Tiède`, `Froid`, atterrissage sur Liste vide avec message et deux boutons |
| 4 | E2E-04 | Import (jeu réduit de 30 lignes, avec doublons et erreurs) | Dépôt, mapping, aperçu de 5 lignes, progression, rapport (nombres attendus), téléchargement des erreurs ; le gros fichier de 5000 lignes est testé en INT, hors E2E |
| 5 | E2E-05 | Recherche et filtres | Recherche, filtre Étiquette + Étape, tri, état « aucun résultat » |
| 6 | E2E-06 | Création manuelle puis doublon | Création, puis tentative avec même email : blocage et lien « Voir la fiche » |
| 7 | E2E-07 | Glisser-déposer crée une Activité | Carte déplacée, compteurs mis à jour, ouverture de la fiche : Activité « changement d'étape » visible |
| 8 | E2E-08 | Note et fil d'activité | Ajout d'une note, entrée en haut du fil, date relative |
| 9 | E2E-09 | Rôle lecture seule | Interface sans actions d'écriture, tentatives directes refusées |
| 10 | E2E-10 | Suppression avec confirmation | Annulation (rien supprimé), puis confirmation (contact disparu de la Liste et du Kanban) |
| 11 | E2E-11 | Suppression d'étape bloquée | Étape avec contacts : message explicite ; après déplacement des contacts : suppression réussie |
| 12 | E2E-12 | Suppression d'une étiquette utilisée | Étiquette retirée de la Liste et des fiches, contacts toujours présents |

Le flux de paiement Stripe (`testing.md` n°2) ne fait pas partie de la Phase 1 (hors périmètre PRD Phase 1) et n'est pas planifié ici.

---

## 6. Tests de vocabulaire et d'états

### 6.1 Vocabulaire français (PRD Phase 1 §2, PRD central §7)

| ID | Test | Type |
|---|---|---|
| V-01 | Libellés officiels présents : Prospect, Client, Élève, Étape, Étiquette, Activité, Origine, Score, Parcours commercial | E2E (assertions sur le texte affiché) |
| V-02 | Aucun terme anglais visible dans l'interface sur l'ensemble des écrans (Pipeline, Tag, Source, Lead, Stage, Activity, Kanban, Dashboard, Import, Delete, Save, Cancel…) : balayage automatique du texte rendu de chaque page, avec liste de mots interdits | E2E |
| V-03 | Valeurs d'énumération techniques (`prospect`, `client`, `eleve`, `note`, `stage_change`…) jamais affichées brutes | E2E + U (fonction de libellés) |
| V-04 | Messages d'erreur serveur (Zod, base, authentification) traduits en français ; aucun message anglais par défaut d'une bibliothèque | U + E2E |
| V-05 | Dates, nombres et pluriels au format français (« 1 contact », « 4 200 contacts ») | U |
| V-06 | Textes de l'interface issus d'un fichier de libellés centralisé (préparation à l'internationalisation, `PRD.md` §4) : aucun libellé en dur dans les composants | Revue qa |
| V-07 | Attributs d'accessibilité (`aria-label`, `title`, texte alternatif) en français | E2E |
| V-08 | E-mails ou messages système d'authentification (réinitialisation, vérification) en français s'ils existent | M (à vérifier selon périmètre auth) |

### 6.2 États d'interface (PRD Phase 1 §5)

| ID | État | Écrans | Attendu | Type |
|---|---|---|---|---|
| V-10 | Liste vide | Liste | Message d'accueil + boutons « Importer des contacts » et « Créer un contact » | E2E |
| V-11 | Colonne vide | Parcours commercial | « Aucun contact à cette étape », sans traitement spécial | E2E |
| V-12 | Chargement | Liste, Kanban, fiche, fil | Squelettes de lignes/cartes (pas de spinner générique seul) ; réseau ralenti artificiellement | E2E |
| V-13 | Erreur de chargement | Liste, Kanban, fiche | Message en français et possibilité de réessayer, pas d'écran blanc | E2E |
| V-14 | Erreur d'import | Import | Rapport clair, jamais un blocage silencieux | E2E + INT |
| V-15 | Recherche sans résultat | Liste | Message explicite invitant à modifier les filtres | E2E |
| V-16 | Fil d'activité sans note | Fiche | Au moins l'entrée de création ; pas d'état vide inattendu | E2E |
| V-17 | Fiche introuvable / accès refusé | Fiche | Même page « Introuvable » dans les deux cas | E2E |
| V-18 | Mode sombre / clair, mobile | Principaux écrans | Textes lisibles, pas de débordement | M |

---

## 7. Table de traçabilité

### 7.1 Critères d'acceptation du PRD Phase 1 §6

| Critère d'acceptation | Cas qui le couvrent | Automatisable | Validation manuelle |
|---|---|---|---|
| 1. Import de 5000 lignes réussi, rapport cohérent | I-10, I-11, I-12, I-13, I-14, I-15, I-16, I-19, I-20, E2E-04, jeu §4 | Oui sur fichier synthétique | **Oui** : fichier réel de Medo (V7), durée acceptable (seuil à fixer) |
| 2. Contact créé, retrouvé par recherche, filtré par étiquette et par étape | C-01, S-01, S-02, S-07, S-08, S-16, E2E-05, E2E-06 | Oui | Non |
| 3. Glisser-déposer met à jour l'étape ET génère une Activité visible | K-05, K-06, K-08, E2E-07, A-03 | Oui (glisser-déposer simulé) | Oui : ressenti du glisser-déposer sur le vrai écran |
| 4. Impossible de créer deux contacts avec le même email | C-05, C-06, C-07, I-13, I-14, F-16, ISO-19, ISO-20, E2E-06 | Oui | Non |
| 5. Impossible de supprimer une étape avec des contacts | K-17, K-18, K-19, E2E-11 | Oui | Non |
| 6. Toutes les actions en français avec le vocabulaire §2 | V-01 à V-08, V-10 à V-17 | **Partiellement** : le balayage détecte les mots interdits connus, pas la qualité de la langue ni un terme anglais inattendu | **Oui** : relecture complète par Medo |

### 7.2 Critères de fin d'épic (`docs/TASKS.md`)

| Épic | Critère de fin | Cas qui le couvrent | Remarque |
|---|---|---|---|
| 1.6 | Connexion, workspace fonctionnel avec valeurs par défaut, sans erreur de sécurité inter-workspace | F-01 à F-13, F-15 à F-17, ISO-01 à ISO-37, E2E-01 à E2E-03 | La suite d'isolation complète doit être verte (aucune exception) |
| 1.1 | Contact créé, consulté, modifié, supprimé de bout en bout depuis l'interface | C-01 à C-25, E2E-06, E2E-10 | Automatisable |
| 1.2 | Glisser-déposer met à jour l'étape et génère une trace dans l'historique | K-05, K-06, K-13 à K-18, E2E-07, E2E-11 | Automatisable ; ressenti à valider en M |
| 1.3 | Import de 5000 contacts existants sans erreur bloquante, avec rapport exploitable | I-01 à I-27, §4, E2E-04 | « Exploitable » est subjectif : Medo juge le rapport et le fichier d'erreurs sur ses vrais contacts |
| 1.4 | Segment isolable en quelques clics (ex. Prospects chauds importés il y a moins d'un mois) | S-01 à S-26, E2E-05, E2E-12 | « En quelques clics » : à définir (§9) ; le filtre par ancienneté n'est pas explicite dans le PRD |
| 1.5 | Fil affiche création, changements d'étape et notes | A-01 à A-16, E2E-08 | Automatisable |

### 7.3 Règles métier (PRD Phase 1 §4) et transverses

| Règle | Cas |
|---|---|
| Email en double à l'import | I-13, I-14, I-20, ISO-15 |
| Email en double en création manuelle | C-05, C-06, C-07 |
| Email invalide | C-03, C-12, I-15, F-17 |
| Suppression d'une étiquette utilisée | S-19, ISO-21, E2E-12 |
| Suppression d'une étape utilisée | K-17, K-18, E2E-11 |
| Score de lead manuel, non calculé | Voir §9 (champ Score absent de la liste des écrans du PRD : où et comment le saisir) |
| `workspaceId` partout (`PRD.md` §8) | F-13, F-14, ISO-01 à ISO-37 |
| Une Activité par action sur un contact (`PRD.md` §8) | C-08, C-14, K-06, S-18, S-23, A-15, A-16 |
| RGPD : consentement tracé, désinscription | **Non testable en Phase 1** : aucune règle ni écran défini dans le PRD Phase 1 (§9) |

### 7.4 Critères non testables automatiquement

- Qualité et naturel du français (critère §6 n°6) : relecture humaine.
- Performance « acceptable » et ressenti d'utilisation avec 5000 contacts : seuil non défini.
- Rapport d'import « exploitable » : jugement de Medo.
- Segment « en quelques clics » : à quantifier.
- Lisibilité sur écran réel (mobile, mode sombre) : manuel.

---

## 8. Définition de « prêt à cocher » et ordre d'exécution

### 8.1 Conditions pour cocher une tâche ou un épic dans `docs/TASKS.md`

| # | Condition |
|---|---|
| 1 | Un cas nominal **et** au moins un cas d'erreur existent pour chaque user story concernée (voir §3) |
| 2 | `npm run test` **et** `npm run test:e2e` ont été **réellement exécutés** et sont verts ; une case n'est jamais cochée sur simple lecture de code |
| 3 | Un test flaky (intermittent) n'est pas ignoré : il est documenté (fichier, fréquence, hypothèse) avant tout cochage |
| 4 | Pour tout épic : suite d'isolation (§2) verte pour les opérations de l'épic ; **aucune exception** |
| 5 | Revue de la checklist de `security.md` : session puis Zod puis ownership/workspace dans l'ordre, filtre `workspaceId` sur chaque requête, `select` explicite, aucun secret, aucune erreur interne exposée, signature du webhook si applicable |
| 6 | Chaque action sur un contact crée son Activité ; vocabulaire français conforme (V-02) |
| 7 | Cas limites vérifiés : chaîne vide, email invalide, email en doublon, membre d'un autre workspace, rôle lecture seule |
| 8 | Tout bug trouvé est signalé précisément (fichier, ligne, attendu vs observé) à l'agent responsable, pas corrigé silencieusement par qa |
| 9 | Après le cochage et les tests verts : proposition de commit via `/commit-ready`, jamais d'exécution directe de `git commit` |
| 10 | Phase terminée seulement quand tous les épics sont cochés, la suite complète est verte **et** que Medo a validé les critères de §6 sur ses vrais 5000 contacts |

### 8.2 Ordre d'exécution recommandé dans la CI

| Ordre | Étape | Arrêt si échec |
|---|---|---|
| 1 | Lint, vérification des types, format | Oui |
| 2 | Tests unitaires Vitest (rapides, sans base) | Oui |
| 3 | Migrations sur base PostgreSQL de test (Docker) | Oui |
| 4 | Tests d'intégration Vitest, **en commençant par la suite d'isolation** | Oui (échec d'isolation = bloquant absolu) |
| 5 | Import du fichier synthétique de 5000 lignes (§4) et mesure de durée | Oui sur résultat faux ; mesure de durée informative tant que le seuil n'est pas fixé |
| 6 | Build de l'application | Oui |
| 7 | Playwright : E2E-01 (protection des routes) en premier, puis auth, onboarding, puis le reste par priorité | Oui |
| 8 | Balayage du vocabulaire (V-02) | Oui |
| 9 | `npm audit --audit-level=high` | Oui avant déploiement |

Quand le RLS sera ajouté (ADR 001), la suite d'isolation est rejouée **telle quelle**, plus un jeu de tests qui vérifie que, même sans le filtre applicatif, la base refuse l'accès croisé (défense en profondeur).

---

## 9. Risques, trous et questions pour Medo

Aucune de ces questions n'est tranchée dans ce plan ; les cas concernés sont marqués « à confirmer ».

| # | Sujet | Question | Cas concernés |
|---|---|---|---|
| Q1 | Performance | Quelle durée maximale acceptable pour l'import de 5000 lignes, l'affichage de la Liste, la recherche, le Kanban ? | §4.5, I-10, S-13, K-20 — **tranché le 27/10/2026 pour K-20** : 100 cartes par colonne, total réel affiché ; seuils de durée encore à définir |
| Q2 | Export volumineux | Existe-t-il une limite de lignes à l'export ? Que se passe-t-il au-delà (téléchargement différé, refus, découpage) ? | I-22, I-27 |
| Q3 | Casse des emails | Un email est-il comparé sans tenir compte des majuscules et des espaces, et stocké en minuscules ? (hypothèse retenue dans §4, à valider) | C-04, C-06, I-13, I-14, S-02 |
| Q4 | Casse des étiquettes | `chaud` et `Chaud` sont-elles la même étiquette ? Doublon de nom autorisé ? Même question pour les noms d'étapes. | S-15, K-15 |
| Q5 | Rapport d'import | Faut-il distinguer « doublons dans la base » et « doublons dans le fichier » ? Une ligne en doublon interne compte-t-elle « ignorée » même si la première occurrence est créée ? | §4.2, I-11, I-14 |
| Q6 | Doublon interne | Quelle occurrence est conservée : la première, la dernière, ou celle avec le plus de champs renseignés ? | I-14 |
| Q7 | Activités à l'import | Un contact importé reçoit-il une Activité « création du contact » ? (4 200 Activités d'un coup ; règle transverse oui, PRD import silencieux) | I-18, A-15, §4.2 |
| Q8 | Étiquettes et Activités | L'ajout/retrait d'étiquette doit-il créer une Activité ? Le PRD §3.6 ne liste que 3 types en Phase 1 (création, étape, note), alors que la règle transverse dit « toute action ». | S-18, S-22, A-15 |
| Q9 | Rôles | L'éditeur peut-il supprimer un contact, gérer étapes et étiquettes, importer ? Qui peut exporter ? | ISO-35 à ISO-37, I-21 |
| Q10 | Actions groupées croisées | Si la sélection contient un identifiant d'un autre workspace : traitement partiel des identifiants valides ou rejet complet ? | ISO-09 |
| Q11 | Origine manuelle | Quelle origine pour un contact créé à la main ou via `POST /api/contacts` ? Les phases futures ajouteront-elles des origines filtrables ? | C-09, ISO-17 |
| Q12 | Score | Où le score est-il saisi et affiché (colonne de la Liste, fiche) ? Aucun écran du PRD ne le mentionne : pas de cas de test possible tant que ce n'est pas défini. | §7.3 |
| Q13 | Filtre par ancienneté | L'exemple « importés il y a moins d'un mois » exige un filtre par date de création : est-il dans le périmètre (le PRD §3.4 liste seulement Type, Origine, Étiquette, Étape) ? | S-12, fin d'épic 1.4 |
| Q14 | Dernière étape | Peut-on supprimer la dernière étape restante ? Quelle étape initiale si aucune ? | K-19, C-01 — **tranché le 27/10/2026** : suppression de la dernière étape refusée (`LAST_STAGE`), il en reste toujours au moins une |
| Q15 | Upsert | Pour `POST /api/contacts`, un champ absent du corps efface-t-il la valeur existante, ou est-elle conservée ? Qu'est-ce qui est écrasé au juste, alors que l'import, lui, n'écrase jamais ? | F-16 |
| Q16 | Recherche et accents | La recherche doit-elle ignorer les accents (`helene` trouve `Hélène`) ? | S-03, S-11 |
| Q17 | Encodage | Faut-il gérer les fichiers Windows-1252 (anciens exports Systeme.io) ou seulement UTF-8 ? | I-07, variante V4 |
| Q18 | Taille maximale du fichier | Limite de taille et de nombre de lignes à l'import ? | I-22 |
| Q19 | Interruption d'import | Si l'import échoue en cours de route, tout est-il annulé ou garde-t-on les lots déjà traités ? | I-19 |
| Q20 | Conservation des filtres | Les filtres, la recherche et le tri doivent-ils être conservés au retour d'une fiche ? | S-10 |
| Q21 | Accessibilité | Alternative clavier au glisser-déposer attendue ? Niveau d'accessibilité visé ? | K-21 — **tranché le 27/10/2026** : menu « Changer l'étape » accessible au clavier sur chaque carte ; pas de Kanban clavier complet en Phase 1 |
| Q22 | RGPD | Quel comportement de Phase 1 pour le consentement et la désinscription (champ, suppression des données à la demande) ? Rien n'est défini, donc non testable. | §7.3 |
| Q23 | Rate limiting | Seuils attendus (nombre de tentatives, durée) pour l'authentification ? | F-19 |
| Q24 | Suppression d'étiquette | Confirmation demandée avant suppression d'une étiquette utilisée (hypothèse retenue) ? | S-20 |
| Q25 | Jeu de données | Medo accepte-t-elle de fournir un extrait anonymisé (ou la forme exacte de l'en-tête de son export Systeme.io) pour que le fichier synthétique ressemble au réel ? | §4 |

**Risques principaux :**
1. Fuite inter-workspace par oubli d'un filtre sur une nouvelle requête : atténué par ISO-xx, F-14 et le RLS (second temps).
2. Doublons par concurrence (import simultané à une création manuelle) : contrainte d'unicité en base à vérifier (C-07).
3. Import long ou bloquant à 5000 lignes : seuil non défini (Q1).
4. Activités manquantes sur certaines voies (import, action groupée, `POST /api/contacts`) : A-15 les balaie toutes.
5. Vocabulaire anglais qui s'échappe via des messages de bibliothèques : V-02 et V-04.

---

**Note d'alignement :** ce plan parle d'entités (contact, étape, étiquette, Activité, origine) et non de colonnes, routes ou fonctions. Les noms exacts (tables, champs, routes, actions serveur, types d'Activité) seront alignés sur `docs/phases/phase-1-spec-technique.md` une fois sa réécriture terminée. Les identifiants de cas ne changent pas à cette occasion.
