# Backlog détaillé — Phase 1 : CRM

**Documents liés :** `docs/phases/phase-1-spec-technique.md` (schéma, API, sécurité), `docs/phases/phase-1-prd.md` (comportements, règles métier, écrans), `docs/phases/phase-1-plan-de-tests.md` (plan de tests)
**Légende statut :** ⬜ À faire · 🟨 En cours · ✅ Fait · 🔁 À revoir (voir Journal de bord)

> **Ordre de livraison révisé (27/10/2026, voir Journal) :** 1.3 Import / export → 1.4 Segmentation (avec segments enregistrés) → 1.5 Fil d'activité → re-habillage (identité, libellés « Parcours » et « Segment »). Les épics 1.6, 1.1 et 1.2 sont faits.

---

## Épic 1.6 — Fondations techniques
*(traitée en premier car tout le reste en dépend)*

| Tâche | Statut |
|---|---|
| Création du schéma Drizzle (workspaces et membres via le plugin *organization* de BetterAuth ; contacts, sources, tags, contact_tags, pipeline_stages, interactions) | ✅ |
| Filtre `workspaceId` obligatoire sur toutes les requêtes + test d'isolation inter-workspace (RLS PostgreSQL ajouté dans un second temps, ADR 001) | ✅ |
| Authentification (connexion, création de compte) | ✅ |
| Création automatique d'un workspace à la première connexion | ✅ |
| Création automatique des 5 étapes de pipeline par défaut | ✅ |
| Création automatique des 3 étiquettes par défaut | ✅ |
| Création automatique de l'origine par défaut « Saisie manuelle » | ✅ |
| Endpoint `POST /api/contacts` (upsert par email) — point de contrat pour les phases futures | ✅ |
| Reprise du template Studio Admin : élagage, passage en français, retrait du Google Tag, de `vercel.json` et du `robots.txt` d'origine (ADR 002) | ✅ |

**Critère de fin d'épic :** un utilisateur peut se connecter, obtenir un workspace fonctionnel avec ses valeurs par défaut, sans erreur de sécurité inter-workspace.

---

## Épic 1.1 — Gestion des contacts

| User story | Tâches | Statut |
|---|---|---|
| En tant qu'admin, je veux créer un contact manuellement | Formulaire de création (email obligatoire, prénom, nom, téléphone, type, étape initiale) | ✅ |
| | Validation de format email | ✅ |
| | Blocage si email déjà existant dans le workspace + lien vers la fiche existante | ✅ |
| En tant qu'admin, je veux consulter une fiche contact complète | Page fiche contact : coordonnées éditables en ligne | ✅ |
| | Sélecteurs Type / Étape / Étiquettes | ✅ |
| | Champ Notes libres avec sauvegarde automatique | ✅ |
| | Champ Origine en lecture seule | ✅ |
| | Champ Score (entier, saisie manuelle) éditable sur la fiche | ✅ |
| En tant qu'admin, je veux accéder à mes contacts | Liste minimale paginée (50 par page, tri par date de création décroissante) pour atteindre les fiches ; recherche, filtres et tri restent dans l'épic 1.4 | ✅ |
| En tant qu'admin, je veux supprimer un contact | Confirmation explicite avant suppression définitive (pas de corbeille en Phase 1) | ✅ |

**Critère de fin d'épic :** un contact peut être créé, consulté, modifié et supprimé de bout en bout depuis l'interface.

---

## Épic 1.2 — Parcours commercial (vue Kanban)

| User story | Tâches | Statut |
|---|---|---|
| En tant qu'admin, je veux voir mes contacts organisés par étape | Colonnes générées dynamiquement depuis `pipeline_stages`, dans l'ordre configuré | ✅ |
| | Carte contact : nom, origine, étiquettes en pastilles | ✅ |
| | Compteur de contacts par colonne | ✅ |
| | Limite d'affichage : 100 cartes par colonne, total réel visible | ✅ |
| En tant qu'admin, je veux faire progresser un contact par glisser-déposer | Drag & drop fonctionnel entre colonnes | ✅ |
| | Alternative clavier au glisser-déposer : menu « Changer l'étape » sur chaque carte | ✅ |
| | Mise à jour de `pipeline_stage_id` du contact | ✅ |
| | Création automatique d'une Activité "changement d'étape" | ✅ |
| En tant qu'admin, je veux configurer mes étapes | Écran de gestion des étapes (créer, renommer, réordonner, couleur) | ✅ |
| | Blocage de suppression d'une étape si des contacts y sont rattachés (message explicite) ou s'il s'agit de la dernière étape | ✅ |

**Critère de fin d'épic :** le glisser-déposer met à jour l'étape et génère une trace dans l'historique du contact.

*Trace vérifiée en base par les tests d'intégration ; son affichage sur la fiche arrive avec l'épic 1.5.*

---

## Épic 1.3 — Import / export

| User story | Tâches | Statut |
|---|---|---|
| En tant qu'admin, je veux importer mes 5000 contacts existants | Upload de fichier CSV | ✅ |
| | Étape de mapping des colonnes (email obligatoire, autres champs optionnels) | ✅ |
| | Étape d'aperçu (5 premières lignes mappées) avant validation | ✅ |
| | Traitement en masse avec barre de progression | ✅ |
| | Détection et exclusion des doublons (email déjà existant) sans écraser le contact existant | ✅ |
| | Rejet des lignes à email invalide/manquant, sans interrompre le reste de l'import | ✅ |
| | Rapport de fin d'import (créés / doublons ignorés / erreurs) avec détail téléchargeable | ✅ |
| | Attribution automatique de l'origine "Import manuel" horodatée | ✅ |
| | Étape des contacts importés = première étape (import refusé si aucune étape) | ✅ |
| | Activité « création du contact » pour chaque contact importé | ✅ |
| En tant qu'admin, je veux exporter une sélection de contacts | Export CSV depuis la Liste : sélection, résultats du filtre ou tous les contacts | ✅ |

**Critère de fin d'épic :** l'import du fichier de 5000 contacts existants se déroule sans erreur bloquante, avec un rapport exploitable.

---

## Épic 1.4 — Segmentation (étiquettes, filtres, recherche, segments enregistrés)

| User story | Tâches | Statut |
|---|---|---|
| En tant qu'admin, je veux retrouver un contact rapidement | Barre de recherche temps réel (nom/email) | ✅ |
| | Filtres combinables : Type, Origine, Étiquette, Étape | ✅ |
| | Filtre par date de création (depuis / jusqu'au), pour « importés il y a moins d'un mois » | ✅ |
| | Tri par colonne (date de création, nom) | ✅ |
| | Filtres et tri portés par l'adresse (lien partageable, retour arrière fidèle) | ✅ |
| En tant qu'admin, je veux organiser mes contacts par étiquette | Écran Paramètres > Étiquettes : création, renommage, couleur (palette), suppression | ✅ |
| | Ajout/retrait d'étiquette sur une fiche contact | ✅ |
| | Suppression d'une étiquette utilisée → retirée de tous les contacts sans les supprimer (nombre de contacts concernés annoncé avant confirmation) | ✅ |
| En tant qu'admin, je veux agir sur plusieurs contacts à la fois | Sélection multiple depuis la Liste | ✅ |
| | Actions groupées : ajouter une étiquette, changer l'étape | ✅ |
| | Portée : la sélection, ou tous les contacts qui correspondent au filtre (nombre exact confirmé avant l'action) | ✅ |
| | Une Activité par contact réellement modifié : changement d'étape, étiquette ajoutée ou retirée (types `tag_added` / `tag_removed`, ADR 003) ; la suppression d'une étiquette n'en écrit pas | ✅ |
| En tant qu'admin, je veux exporter le résultat d'un filtre | Export CSV des résultats du filtre en cours (clôt I-24 de l'épic 1.3) | ✅ |
| En tant qu'admin, je veux enregistrer un filtre comme Segment | Enregistrer le filtre courant sous un nom (table `segments`, ADR 003) ; réservé à l'admin ; filtre glissant « depuis moins de N jours » en plus des dates fixes | ✅ |
| | Liste des Segments avec effectif ; ouvrir un Segment applique son filtre à la Liste (écran `/segments` et sélecteur dans la Liste) ; critères devenus caducs ignorés et signalés | ✅ |
| | Renommer et supprimer un Segment (admin seul) | ✅ |

**Critère de fin d'épic :** un segment de contacts (ex: "Prospects chauds importés il y a moins d'un mois") peut être isolé en quelques clics.

---

## Épic 1.5 — Fil d'activité

| User story | Tâches | Statut |
|---|---|---|
| En tant qu'admin, je veux voir l'historique complet d'un contact | Liste chronologique inversée des Activités sur la fiche contact | ✅ |
| | Icône différenciée par type d'Activité | ✅ |
| | Affichage de date relative ("il y a 2 jours") | ✅ |
| En tant qu'admin, je veux ajouter une note manuelle | Bouton "Ajouter une note" créant une Activité de type note | ✅ |
| Structure extensible pour les phases futures | Champ `metadata` (jsonb) prêt à recevoir des événements type "quiz complété", "RDV pris" sans changement de schéma | ✅ |

**Critère de fin d'épic :** le fil d'activité affiche correctement la création du contact, les changements d'étape et les notes manuelles.

## Finitions de Phase 1 (ajoutées le 28/11/2026, voir Journal)

| User story | Tâches | Statut |
|---|---|---|
| En tant que coach, je veux écrire à un contact sur WhatsApp depuis sa fiche | Bouton « WhatsApp » (lien `wa.me`) construit depuis le téléphone ; numéro national à 10 chiffres commençant par 0 lu comme français (+33) ; bouton absent si le numéro est inexploitable ; les boutons « Appeler » et « Écrire » sont retirés (demande de l'utilisateur : les échanges passeront par l'emailing ; numéro et adresse restent copiables) ; « Supprimer » redevient un bouton visible (admin) au lieu d'un menu | ✅ |
| En tant que coach, je veux noter une séance de coaching | Choix « Note » / « Note de séance » dans la saisie du fil ; la note de séance propose un canevas (objectif, travail réalisé, prochaine étape) et s'affiche comme « Note de séance » (Activité `note`, `metadata.kind = "session"`, sans migration) | ✅ |
| En tant que coach, je veux voir l'état de ma base en arrivant | Tableau de bord réel minimal (`/tableau-de-bord`, page d'accueil) : total, nouveaux contacts du mois comparés au mois précédent, part de contacts segmentés (au moins une étiquette), répartition par Étape et par origine (chaque ligne ouvre la Liste filtrée), derniers contacts créés ; l'entrée de navigation perd son badge « aperçu » | ✅ |
| | Sélecteur de période dans l'adresse (7 jours, 30 jours par défaut, 12 mois, Tout depuis le premier contact, personnalisé) : nouveaux contacts comparés à la période précédente, graphique des nouveaux contacts (par jour, semaine ou mois), origines des nouveaux contacts ; total, segmentation, clients et Étapes restent un état de toute la base ; boutons « Importer » et « Nouveau contact » retirés de l'en-tête (demande de l'utilisateur) | ✅ |

---

## Suivi global de la phase

| Épic | Statut global |
|---|---|
| 1.6 Fondations techniques | ✅ |
| 1.1 Gestion des contacts | ✅ |
| 1.2 Parcours commercial | ✅ |
| 1.3 Import / export | ✅ (export du résultat d'un filtre livré avec 1.4) |
| 1.4 Segmentation | ✅ |
| 1.5 Fil d'activité | ✅ |

**Phase 1 terminée quand :** tous les épics ci-dessus sont ✅, et les critères d'acceptation du `docs/phases/phase-1-prd.md` (section 6) sont validés par Medo en conditions réelles (avec les vrais 5000 contacts importés).

---

*Pour toute tâche découverte manquante ou mal faite après le passage à la Phase 2, consigner l'écart dans `docs/JOURNAL.md` avant de revenir modifier ce backlog.*
