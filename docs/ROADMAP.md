# Feuille de route — versions livrables et horizon des 7 modules

**Depuis le 2026-12-05 (décision de l'utilisateur, voir `docs/JOURNAL.md`)**, le produit avance par **versions livrables** et non plus par phases verrouillées. Une version traverse plusieurs modules par tranches fines ; son **périmètre est figé** une fois lancée : toute idée nouvelle va au backlog de la version suivante, sauf si elle bloque le test. Les 7 modules (anciennes phases) restent **l'horizon du produit** : chaque épic y est rattaché à une version.

**Niveau de détail :** épics uniquement. Le détail (user stories, tâches, statut) vit dans `docs/TASKS.md` pour la version en cours ; les PRD et spécifications techniques déjà écrits par phase (`docs/phases/`) restent la référence des épics qu'ils décrivent. Tout ajustement significatif de ce document est d'abord noté dans `docs/JOURNAL.md`.

**Légende de l'état :** Fait · Reste (ce qui manque pour la version visée) · À faire · Reporté (version indiquée).

---

## Vue d'ensemble

| Version | Objectif | État |
|---|---|---|
| **V1 — MVP de test (bêta privée)** | Mettre entre les mains de Medo, puis de 2 ou 3 coachs invités, un outil réel qui capte (quiz), organise (CRM) et écrit (e-mailing) aux contacts, en ligne sur le VPS de l'utilisateur | **Active** — fonctionnalités codées et testées ; reste le lot « Mise en bêta » |
| **V2 — Version suffisante** | Couvrir le quotidien d'un coach sans outil tiers pour la capture, l'e-mailing et le rendez-vous ; ouvrir l'inscription | À cadrer d'après le bilan du test V1 |
| **V3 et suivantes** | Compléter l'horizon : webinaire, challenge, formations et paiement, réseaux sociaux, blog, revente SaaS | Horizon |

---

## V1 — MVP de test (bêta privée)

**Objectif.** Vérifier en conditions réelles que la boucle « capter → organiser → écrire » fonctionne et tient seule : Medo d'abord (sa vraie base, son quiz, sa newsletter, une Séquence de bienvenue), puis 2 ou 3 coachs sur invitation, chacun dans son propre espace.

**Périmètre (figé).**

| Module | Épics inclus | État |
|---|---|---|
| CRM | 1.1 Contacts, 1.2 Parcours, 1.3 Import / export, 1.4 Segmentation (Étiquettes, filtres, Segments), 1.5 Fil d'activité, 1.6 Fondations techniques, finitions (tableau de bord, WhatsApp, note de séance) | Fait. Reste : import réel de la base de Medo (lot « Mise en bêta ») |
| Lead magnets | 2.1 Quiz (constructeur, page publique, capture, statistiques, modes profils et plages de score) | Fait. Reste : recette « Talent Impact » sur téléphone avec Medo |
| | 2.5 Attribution, lot 1 (canal figé, page Attribution, filtre Canal) | Fait |
| E-mailing | 3.6 Fondations d'envoi | Fait (mode simulé ; envoi réel validé en liste d'autorisation). Reste : prérequis de production |
| | 3.5 Conformité RGPD | Fait. Reste : relecture du texte de consentement du quiz, attestation de la base de Medo |
| | 3.2 Campagnes ponctuelles, **sans** « Programmer l'envoi » | Fait |
| | 3.3 Modèles réutilisables (dont 7 Modèles de départ et aperçu) | Fait |
| | 3.4 Statistiques d'engagement | Fait. Reste : vérification des clics avec de vrais événements Resend |
| | 3.1 Séquences, sous-lot **3.1a** | Fait. Reste : validation des critères du PRD de phase 3 §7.4 par Medo |
| Rendez-vous | **Lien de prise de rendez-vous externe** (ex. Calendly) utilisable dans les e-mails, à la place du module natif | À faire (lot « Mise en bêta ») |
| Mise en bêta | Déploiement Docker via **Coolify sur le VPS de l'utilisateur** (PostgreSQL intégré, migrations au démarrage, tâche planifiée pour l'envoi — ADR 010), inscription fermée (premier administrateur par variables, invitations), domaine d'envoi Resend et webhook signé public, pages légales minimales, sauvegardes, suivi des erreurs, retour des testeurs, guide des testeurs | À faire — backlog détaillé dans `docs/TASKS.md` |

**Critères de sortie de la V1.**
1. Le lot « Mise en bêta » est terminé (critère de fin de lot dans `docs/TASKS.md`).
2. Le test bêta a duré au moins 4 semaines (2 semaines Medo seul, puis au moins 2 semaines avec les coachs invités).
3. Les critères de réussite du test (ci-dessous) sont mesurés ; un bilan écrit au Journal liste ce qui est atteint, ce qui ne l'est pas et les retours des testeurs.
4. Le périmètre de la V2 est confirmé ou ajusté par l'utilisateur à partir de ce bilan.

**Critères de réussite du test bêta** (proposés le 2026-12-05, **validés tels quels par l'utilisateur le même jour**, test de 4 semaines ; chaque critère se mesure à partir des données de l'application ou d'une observation datée) :

| # | Critère | Mesure |
|---|---|---|
| R1 | **Séquence autonome** : la Séquence de bienvenue branchée au quiz « Talent Impact » tourne 14 jours consécutifs sans intervention technique | Chaque inscription de la période a reçu ses e-mails à l'échéance ou porte une sortie tracée avec son motif ; aucune relance manuelle de la file |
| R2 | **Newsletter en autonomie** : Medo rédige, teste et envoie sa newsletter mensuelle seul | Envoi réel fait sans aide, en moins de 30 minutes de la création à la confirmation |
| R3 | **Zéro envoi non consenti** | Aucun message envoyé à un contact qui n'était pas éligible (consentement valide, non désinscrit, non injoignable) au moment de l'envoi, vérifié par requête de contrôle en fin de test |
| R4 | **Désinscription effective** | 100 % des désinscriptions (lien du pied de page, bouton de la messagerie, plainte) appliquées immédiatement : aucun message envoyé après la désinscription |
| R5 | **Délivrabilité** | SPF, DKIM et DMARC en « pass » ; messages de contrôle reçus en boîte de réception (Gmail, Outlook) ; taux de rebond < 2 % et de plainte < 0,1 % sur les envois réels |
| R6 | **Capture sans perte** | Le quiz capte des contacts réels (cible indicative : 20 sur la période) ; chaque capture a son contact, son canal, son Étiquette de profil et son Activité « Quiz complété » |
| R7 | **Base utile** | La base réelle de Medo est importée et attestée ; sa part de contacts segmentés (au moins une Étiquette, indicateur du tableau de bord) passe de 0 % à au moins 50 % |
| R8 | **Adoption par les coachs invités** | Au moins 2 des coachs invités, guide en main, créent leur espace par invitation, importent ou captent des contacts et envoient au moins un e-mail réel (Campagne ou Séquence) sans aide technique |
| R9 | **Stabilité et isolation** | Aucune perte de données ; aucune donnée d'un espace visible dans un autre ; aucune interruption de plus d'une heure passée inaperçue ; une restauration de sauvegarde réussie pendant le test |
| R10 | **Boucle de retours** | Chaque testeur a remonté au moins un retour par le moyen prévu ; chaque retour bloquant est traité ou tranché en moins de 72 h |

---

## V2 — Version suffisante (à confirmer par les retours du test V1)

**Objectif.** Que Medo et les coachs testeurs n'aient plus besoin d'outil tiers pour capter, écrire et prendre rendez-vous, et que de nouveaux coachs puissent s'inscrire seuls.

**Périmètre envisagé** (le périmètre définitif est figé au lancement de la V2, après le bilan V1) :

| Module | Épics | État |
|---|---|---|
| E-mailing | 3.1 Séquences, sous-lot **3.1b** (liste des inscrits, panneau « Séquences actives », « Partir d'un Modèle », voir l'e-mail tel qu'envoyé, dupliquer, modification en direct d'une Séquence active) | Reporté V2 |
| | 3.2 « Programmer l'envoi » d'une Campagne | Reporté V2 |
| Lead magnets | 2.2 Formulaire d'opt-in | Reporté V2 (mis de côté le 2026-11-30) |
| | 2.5 Attribution, lot 2 (détail par campagne, générateur de lien tracké) | Candidat V2, si les retours le demandent |
| Rendez-vous | Prise de rendez-vous native (ancienne Phase 4 : 4.1 à 4.5, découpage minimal décidé au cadrage), remplace le lien externe de la V1 | À faire |
| Accès | Inscription libre (création de compte sans invitation) | Reporté V2 |
| Finitions | Points mineurs ouverts au Journal : badges « Aperçu » de la barre latérale, téléphone coupé dans l'aperçu mobile sur grand écran, objet brut avec `{{prenom}}` au récapitulatif de l'envoi, course étroite de `claimBatch`, ordre des Activités au même horodatage, imports entre routes à déplacer, etc. | Reporté V2 |

**Critères de sortie (provisoires).** Tous les épics retenus sont faits et vérifiés par la QA ; Medo et au moins 2 coachs ont utilisé la V2 un mois sans outil tiers pour la capture, l'e-mailing et le rendez-vous ; un coach non invité peut s'inscrire et envoyer son premier e-mail seul.

---

## V3 et suivantes — horizon

| Module | Épics | État |
|---|---|---|
| Lead magnets | 2.4 Webinaire (mis de côté le 2026-12-01), 2.3 Challenge multi-jours | À faire |
| Formations | Ancienne Phase 6 : formations, espace apprenant, vente de produits digitaux, paiement Stripe | À faire |
| Réseaux sociaux | Ancienne Phase 5 | À faire |
| Blog | Ancienne Phase 7 | À faire |
| Revente SaaS | Abonnements, offres, isolation renforcée (RLS PostgreSQL, ADR 001), facturation | À faire |

L'ordre et le découpage des versions suivantes seront décidés à la clôture de la V2.

---

## Horizon des 7 modules — chaque épic et sa version

### Module 1 — CRM

| Épic | Objectif | Version | État |
|---|---|---|---|
| 1.1 Gestion des contacts | Créer, consulter, modifier une fiche contact | V1 | Fait |
| 1.2 Parcours (Kanban) | Visualiser et faire progresser les contacts par Étape | V1 | Fait |
| 1.3 Import / export | Absorber la base existante et extraire des sélections | V1 | Fait ; reste l'import réel de la base de Medo |
| 1.4 Segmentation | Étiquettes, filtres, recherche, Segments | V1 | Fait |
| 1.5 Fil d'activité | Historique chronologique par contact | V1 | Fait |
| 1.6 Fondations techniques | Multi-tenant (`workspaceId`), authentification, onboarding | V1 | Fait ; RLS PostgreSQL en V3+ (revente) |

### Module 2 — Lead Magnet Manager

| Épic | Objectif | Version | État |
|---|---|---|---|
| 2.1 Quiz | Quiz écrivant directement dans le CRM | V1 | Fait ; reste la recette « Talent Impact » |
| 2.2 Formulaire d'opt-in | Capture rapide sans logique de scoring | V2 | Reporté |
| 2.3 Challenge multi-jours | Séquence de contenu engageante avant la vente | V3+ | À faire |
| 2.4 Webinaire | Inscription, rappels | V3+ | Reporté |
| 2.5 Attribution (UTM) | Savoir quel canal génère quel contact | V1 (lot 1) / V2 (lot 2) | Lot 1 fait ; lot 2 candidat V2 |

### Module 3 — Email Marketing Automation

| Épic | Objectif | Version | État |
|---|---|---|---|
| 3.6 Fondations d'envoi | Envoyer réellement et sans risque | V1 | Fait ; reste la production (domaine, webhook public, tâche planifiée) |
| 3.5 Conformité RGPD | Désinscription et traçabilité du consentement | V1 | Fait ; reste texte de consentement du quiz et attestation |
| 3.2 Campagnes ponctuelles | Envois ciblés hors Séquence | V1 / V2 | Fait ; « Programmer l'envoi » en V2 |
| 3.3 Modèles réutilisables | Gain de temps et cohérence | V1 | Fait |
| 3.4 Statistiques d'engagement | Clics, désinscriptions, rebonds | V1 | Fait ; reste la vérification avec de vrais événements Resend |
| 3.1 Séquences automatisées | Déclenchées par Étiquette ou quiz terminé | V1 (3.1a) / V2 (3.1b) | 3.1a fait ; 3.1b en V2 |

### Module 4 — Prise de rendez-vous

| Épic | Objectif | Version | État |
|---|---|---|---|
| Lien externe | Lien de prise de rendez-vous (ex. Calendly) inséré dans les e-mails | V1 | À faire |
| 4.1 Calendrier de disponibilités | Créneaux configurables | V2 | À faire |
| 4.2 Page de réservation publique | Prise de rendez-vous autonome | V2 | À faire |
| 4.3 Rappels automatiques | Réduction des absences | V2 | À faire |
| 4.4 Intégration visio | Lien généré automatiquement | V2 (si retenu au cadrage) | À faire |
| 4.5 Synchronisation calendrier externe | Éviter les doubles réservations | V2 (si retenu au cadrage) | À faire |

### Module 5 — Réseaux sociaux (V3+)

5.1 Calendrier éditorial · 5.2 Publication programmée · 5.3 Bibliothèque de contenus · 5.4 Statistiques de performance · 5.5 Liens trackés — tous à faire.

### Module 6 — Formations et produits digitaux (V3+)

6.1 Création de formations · 6.2 Espace apprenant · 6.3 Vente de produits digitaux · 6.4 Quiz d'évaluation · 6.5 Gestion des accès — tous à faire.

### Module 7 — Blog (V3+)

7.1 Éditeur d'articles · 7.2 Organisation du contenu · 7.3 Formulaires intégrés · 7.4 Statistiques de trafic — tous à faire.

---

## Trace : l'ancienne organisation par phases (jusqu'au 2026-12-04)

Jusqu'au 2026-12-04, la feuille de route suivait 7 **phases verrouillées** (une phase close avant la suivante) : 1 CRM, 2 Lead Magnet Manager, 3 Email Marketing Automation, 4 Prise de rendez-vous, 5 Réseaux sociaux, 6 Formations et produits digitaux, 7 Blog. En pratique, la Phase 2 a démarré avant la validation de la Phase 1 (2026-11-28) et la Phase 3 avant la clôture de la Phase 2 (2026-12-01), écarts consignés au Journal. Aucune des trois n'a été formellement close. Les numéros d'épics (1.1 à 7.4) sont conservés ; les backlogs détaillés des Phases 1 à 3 restent dans `docs/TASKS.md` comme historique, et les PRD et spécifications de phase dans `docs/phases/`.
