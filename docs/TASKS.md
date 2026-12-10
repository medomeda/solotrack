# Backlog — V1 MVP de test (lot « Mise en bêta »), backlog V2 et historique des Phases 1 à 3

> **Depuis le 2026-12-05, le projet avance par versions livrables** (décision de l'utilisateur, `docs/JOURNAL.md` du 2026-12-05 ; vue d'ensemble dans `docs/ROADMAP.md`). Ce fichier contient, dans l'ordre : le backlog actif **V1 — Lot « Mise en bêta »**, le **Suivi global de la V1**, le **Backlog V2** (reports), puis l'**historique des Phases 1, 2 et 3**, conservé intact (statuts réels ; quelques lignes portent un renvoi vers la V1 ou la V2). **QA par lot** : l'agent `qa` intervient une fois pour le lot, Claude rejoue la vérification complète avant chaque commit.
> **Légende statut :** ⬜ À faire · 🟨 En cours · ✅ Fait · 🔁 À revoir (voir Journal de bord) · ⏸ Mis de côté. **Agents :** [architect] [devops] [backend] [frontend] [qa] [product] ; **[utilisateur]** = fait par l'utilisateur lui-même (Coolify, DNS, Resend, sauvegardes, contenus, recette).

---

# V1 — Lot « Mise en bêta »

**Objectif du lot :** passer du code testé en local à une bêta privée réelle : l'application en ligne sur le VPS de l'utilisateur, accès fermé, envoi réel depuis le domaine vérifié, cadre légal minimal, sauvegardes, retours des testeurs ; puis mise en service avec Medo et ouverture à 2 ou 3 coachs invités.
**Documents liés :** `docs/ROADMAP.md` (périmètre V1 et critères de réussite du test), **ADR 010** (hébergement Coolify, rédigé par l'agent `architect`), `docs/phases/phase-3-spec-technique.md` (envoi, webhooks, exécuteur), `.claude/commands/deploy-checklist.md`.
**Ordre :** B.1 Cadrage → B.2 Hébergement → B.3 Accès fermé → B.4 Envoi réel → B.5 Cadre légal et consentement → B.6 Exploitation → B.7 Testeurs et lien de rendez-vous → B.8 QA du lot → B.9 Mise en service. B.3, B.5 et B.7 (code) peuvent avancer en parallèle de B.2 une fois B.1 tranché. *(Ordre des lignes = ordre d'exécution.)*
**Périmètre figé :** toute idée nouvelle pendant le lot va au Backlog V2, sauf si elle bloque le test (à signaler et consigner au Journal). Les tâches marquées « (proposé) » ne figuraient pas dans la décision du 2026-12-05 : elles attendent l'accord de l'utilisateur.

## B.1 — Cadrage

| User story | Tâches | Statut |
|---|---|---|
| Préalable : décisions techniques | [architect] ADR 010 « Hébergement » : image Docker de production, application et PostgreSQL intégrés dans Coolify sur le VPS, migrations appliquées au démarrage, tâche planifiée Coolify pour l'exécuteur d'envoi (remplace `after()` + GitHub Action de secours prévus pour Vercel Hobby, ADR 008), variables d'environnement, sauvegardes, journaux, procédure de retour arrière ; clôt la ligne du Journal du 2026-10-22 « Hébergeur PostgreSQL de production non choisi » *(rédaction lancée le 2026-12-05)* | ✅ (Accepté le 2026-12-05) |
| | [architect] Conception des ajouts applicatifs du lot (stockage et contrats, migration éventuelle via `/migrate-db`) : premier administrateur créé par variables, invitations, lien de prise de rendez-vous externe, retour des testeurs ; questions tranchées par l'utilisateur le 2026-12-05 (voir Journal) : petit lot invitations en V1 (membres de l'équipe de Medo par lien avec rôle ; coachs testeurs : réouverture temporaire de l'inscription par variable le temps de créer leur espace) ; mot de passe oublié inclus | ⬜ |
| | [utilisateur] Valider les critères de réussite du test bêta proposés dans `docs/ROADMAP.md` (R1 à R10) | ✅ (validés tels quels le 2026-12-05) |

## B.2 — Hébergement sur le VPS (Coolify)

| User story | Tâches | Statut |
|---|---|---|
| En tant que propriétaire, je veux que l'application tourne sur mon VPS | [devops] Dockerfile de production (build Next.js autonome, utilisateur non root, contrôle de santé) et route de santé sans donnée sensible | ✅ (2026-12-10 ; image construite par la CI et Coolify, pas depuis le Mac : réseau trop lent) |
| | [devops] Migrations Drizzle appliquées au démarrage du conteneur (`migrate` seulement, jamais `push`) ; arrêt du démarrage si une migration échoue ; procédure de retour arrière documentée à partir de `drizzle/rollbacks/` | ✅ (2026-12-10) |
| | [devops] Configuration Coolify décrite dans l'ADR 010 : application + PostgreSQL intégré (volume persistant, base non exposée sur Internet, rôle applicatif non superutilisateur) ; `.env.example` complet (base, BetterAuth, Resend, mode d'envoi, liste d'autorisation, secret de l'exécuteur, `TRUST_PROXY=1`, variables du premier administrateur) | 🟨 (Compose, `.env.example` et guide faits le 2026-12-10 ; reste : rôle applicatif non superutilisateur, la base utilise encore l'utilisateur créé par l'image PostgreSQL) |
| | [devops] Tâche planifiée Coolify appelant l'exécuteur d'envoi protégé par secret (fréquence fixée par l'ADR 010) ; vérifier qu'aucune file ne reste en attente sans relance | 🟨 (commande et fréquence dans le guide ; la vérification « aucune file en attente » se fera après le premier déploiement) |
| | [devops] En-têtes de sécurité dans `next.config` (HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, CSP), `npm audit --audit-level=high` ; `/deploy-checklist` réécrit pour Coolify (variables, domaine d'envoi, webhook, tâche planifiée, sauvegardes, `TRUST_PROXY`) | ✅ (2026-12-10 ; CSP vérifiée sans violation sur le rendu réel ; `npm audit --audit-level=high` : aucune vulnérabilité élevée, 4 modérées) |
| | [utilisateur] Dans Coolify : créer l'application et la base, renseigner les variables et secrets, nom de domaine de l'application (DNS) et certificat HTTPS, premier déploiement | ⬜ |
| | [qa] Vérification après déploiement : santé, migrations appliquées, connexion, envoi en mode simulé puis liste d'autorisation, redémarrage du conteneur sans perte de données ni double envoi | ⬜ |

## B.3 — Accès fermé et invitations

| User story | Tâches | Statut |
|---|---|---|
| En tant que propriétaire, je veux que personne ne puisse créer de compte sans y être invité | [backend] Inscription fermée en production (`AUTH_SIGNUP_ENABLED` absente), vérifiée sur l'instance déployée | 🟨 (code et tests faits le 2026-12-10 ; reste la vérification sur l'instance déployée) |
| | [backend] Premier administrateur créé au démarrage à partir de variables d'environnement : idempotent (aucun doublon au redémarrage), workspace provisionné avec ses valeurs par défaut, aucun mot de passe ni e-mail dans les journaux | ✅ (2026-12-10) |
| En tant qu'admin, je veux inviter un coach testeur (et, si l'utilisateur le retient, un membre de mon équipe) | [backend] Invitation par lien à usage unique et à durée limitée, envoyée par e-mail transactionnel (hors règle de consentement marketing, jamais compté dans les statistiques) ; révocation ; décision du 2026-12-05 : le **membre d'équipe** rejoint le workspace de l'admin avec un rôle (lien d'invitation) ; un **coach testeur** crée son propre workspace pendant une réouverture temporaire de l'inscription (`AUTH_SIGNUP_ENABLED=1`, procédure dans le guide Coolify) | ⬜ |
| | [frontend] Écran d'invitations (inviter, invitations en attente, révoquer) réservé à l'admin ; page publique d'acceptation (création du mot de passe, 12 caractères minimum) ; messages en français | ⬜ |
| En tant que testeur, je veux récupérer mon accès si j'oublie mon mot de passe *(validé par l'utilisateur le 2026-12-05)* | [backend] + [frontend] Mot de passe oublié par e-mail transactionnel (lien à usage unique, limitation de débit, réponse identique que le compte existe ou non) | ⬜ |
| Qualité et sécurité | [qa] Vitest et Playwright : inscription refusée sans invitation ; invitation expirée, réutilisée ou révoquée refusée ; un coach invité ne voit rien d'un autre workspace ; rôles ; limitation de débit | ⬜ |

## B.4 — Envoi réel depuis le domaine vérifié

| User story | Tâches | Statut |
|---|---|---|
| En tant que coach, je veux que mes e-mails arrivent en boîte de réception | [utilisateur] Domaine d'envoi Resend : SPF, DKIM et DMARC contrôlés (résultat « pass » sur un message reçu) ; clé d'API « envoi seulement » pour la production | ⬜ |
| | [utilisateur] Webhook Resend déclaré vers l'adresse publique `/api/webhooks/resend` de l'instance, vrai secret de signature dans Coolify | ⬜ |
| | [utilisateur] Expéditeur complet en production : nom affiché, adresse de réponse, raison sociale, **adresse postale** (à renseigner plus tard ; tant qu'elle manque, l'envoi réel reste bloqué, ce qui est voulu) | ⬜ |
| | [devops] Procédure de bascule du mode d'envoi : simulé → liste d'autorisation → réel, documentée dans `/deploy-checklist` | ⬜ |
| | [qa] Vérification avec de vrais événements Resend : Campagne réelle vers des adresses de l'équipe, délivré, clic (Activité `email_clicked` unique), désinscription par le bouton de la messagerie et par le pied de page, rebond sur l'adresse de test Resend ; chaque événement appliqué une seule fois (rejeu) ; ferme les « reste » des épics 3.4 et 3.6 | ⬜ |

## B.5 — Cadre légal et consentement

| User story | Tâches | Statut |
|---|---|---|
| En tant que visiteur, je veux savoir qui traite mes données | [utilisateur] Fournir ou valider le contenu des mentions légales et de la politique de confidentialité (éditeur, hébergeur du VPS, sous-traitants dont Resend, données traitées, finalités, durée de conservation, droits et contact) | ⬜ |
| | [frontend] Pages publiques « Mentions légales » et « Politique de confidentialité », liées depuis les pages publiques (quiz, désinscription, connexion, acceptation d'invitation) | ⬜ |
| En tant que coach, je veux un consentement du quiz juridiquement solide | [backend] Revue du texte de consentement par défaut du quiz (promesse d'e-mails marketing, identité, désinscription) en nouvelle version ; levée de la porte `quiz_consent_reviewed_at` *(tâche déplacée de l'épic 3.5)* | ⬜ |
| | [utilisateur] Relire et valider le texte ; décider du sort des contacts déjà capturés avec l'ancien texte (consignée au Journal) | ⬜ |

## B.6 — Exploitation : sauvegardes et suivi des erreurs

| User story | Tâches | Statut |
|---|---|---|
| En tant que propriétaire, je ne veux perdre aucune donnée | [utilisateur] Sauvegardes de la base dans Coolify : quotidiennes, rétention définie (ADR 010), copie hors du VPS | ⬜ |
| | [devops] Procédure de restauration écrite ; [utilisateur] une restauration réelle testée sur une base jetable, résultat consigné au Journal | ⬜ |
| En tant que propriétaire, je veux savoir quand quelque chose casse | [devops] Journaux structurés lisibles dans Coolify (erreurs serveur, exécuteur d'envoi, webhook), sans donnée personnelle ; alerte en cas d'arrêt du conteneur ou d'échec répété de la tâche planifiée (moyen fixé par l'ADR 010) | ⬜ |

## B.7 — Testeurs et lien de prise de rendez-vous

| User story | Tâches | Statut |
|---|---|---|
| En tant que testeur, je veux signaler un problème ou une idée sans quitter l'outil | [backend] + [frontend] « Donner un retour » dans le menu utilisateur : message libre, page courante et date jointes automatiquement, transmis à l'équipe (moyen fixé en B.1, par exemple e-mail transactionnel) ; confirmation à l'écran | ⬜ |
| En tant que testeur, je veux savoir par où commencer | [product] Guide des testeurs (`docs/guide-testeurs.md`) : premiers pas, importer ses contacts et attester le consentement, créer et publier un quiz, envoyer une Campagne, activer une Séquence, limites connues de la bêta, comment remonter un retour | ⬜ |
| | [frontend] *(proposé)* En production, les entrées de navigation vers les maquettes (`/apercu/*`) des modules hors V1 sont masquées ou clairement signalées comme « bientôt », pour ne pas dérouter les testeurs | ⬜ |
| En tant que coach, je veux proposer un rendez-vous dans mes e-mails sans module de rendez-vous | [backend] Lien de prise de rendez-vous externe (ex. Calendly) enregistré par workspace, adresse `https` validée par Zod, réservé à l'admin (stockage fixé en B.1) | ⬜ |
| | [frontend] Champ « Lien de prise de rendez-vous » dans les Paramètres ; dans l'éditeur, bloc Bouton : « Utiliser mon lien de rendez-vous » ; Modèles de départ qui proposent un rendez-vous : le garde-fou « lien à remplacer » continue de bloquer tant que le lien n'est pas mis | ⬜ |
| | [qa] Vitest (validation, rôles, isolation) ; Playwright : renseigner le lien, l'insérer dans une Campagne, le retrouver dans l'aperçu et dans les liens cliqués | ⬜ |

## B.8 — QA du lot

| User story | Tâches | Statut |
|---|---|---|
| Qualité et sécurité | [qa] Revue de sécurité du lot (checklist de `security.md`) sur l'instance déployée, y compris les points ouverts du Journal qui touchent l'exposition publique : limitation de débit et taille du corps de `POST /api/contacts`, `getSimulatedMessageAction` en mode simulé, rate limiting de l'authentification et des webhooks derrière le proxy de Coolify (`TRUST_PROXY`) | ⬜ |
| | [qa] Suites complètes (types, Biome, Vitest, build, Playwright ; jamais Vitest et Playwright en même temps sur `blm_test`) ; critères d'acceptation des tâches du lot vérifiés par exécution | ⬜ |

## B.9 — Mise en service avec Medo, puis les coachs invités

| User story | Tâches | Statut |
|---|---|---|
| En tant que Medo, je veux travailler sur ma vraie base | [utilisateur] Import de la vraie base de Medo en production (rapport d'import conservé) puis « Enregistrer un consentement attesté » avec un texte d'attestation ; clôt le critère d'import réel de l'épic 1.3 | ⬜ |
| En tant que Medo, je veux capter avec mon quiz | [utilisateur] Recréer le quiz « Talent Impact », le publier et le passer sur un téléphone par une personne non connectée *(tâche « Mise en service » de l'épic 2.1)* | ⬜ |
| En tant que Medo, je veux accueillir automatiquement mes nouveaux contacts | [utilisateur] Activer une Séquence de bienvenue (au moins 3 e-mails, J0, J2, J5) déclenchée par le quiz ; vérifier les critères du PRD de phase 3 §7.4 | ⬜ |
| En tant que Medo, je veux écrire à ma base | [utilisateur] Envoyer la première newsletter réelle à un Segment de contacts consentants | ⬜ |
| En tant que coach invité, je veux tester l'outil sur mon activité | [utilisateur] Après au moins 2 semaines d'usage par Medo sans défaut bloquant : inviter 2 ou 3 coachs, leur remettre le guide | ⬜ |
| Bilan | [product] Mesurer les critères de réussite R1 à R10 à la fin du test, écrire le bilan au Journal, proposer le périmètre figé de la V2 | ⬜ |

**Critère de fin de lot :** l'application tourne sur le VPS via Coolify à une adresse HTTPS, les migrations s'appliquent au démarrage et la tâche planifiée vide la file d'envoi sans intervention ; l'inscription est fermée et Medo est connecté comme premier administrateur ; un coach a créé son espace par invitation ; une Campagne réelle part du domaine vérifié (SPF, DKIM, DMARC « pass ») et ses événements Resend (délivré, clic, désinscription, rebond) sont appliqués une seule fois ; les pages légales sont en ligne et le texte de consentement du quiz est validé ; une restauration de sauvegarde a réussi ; le guide est remis et « Donner un retour » fonctionne ; la base de Medo est importée et attestée, « Talent Impact » publié et passé sur téléphone, la Séquence de bienvenue active. **Le test bêta commence alors** ; la V1 se clôt selon les critères de sortie de `docs/ROADMAP.md`.

---

## Suivi global de la V1

| Bloc | Contenu | Statut |
|---|---|---|
| CRM (épics 1.1 à 1.6, finitions) | Codé et validé par QA | ✅ (import réel en B.9) |
| Quiz (2.1) et Attribution lot 1 (2.5) | Codés et validés par QA | ✅ (recette « Talent Impact » en B.9) |
| E-mailing (3.6, 3.5, 3.2 sans programmation, 3.3, 3.4, 3.1a) | Codés et validés par QA, envoi réel validé en liste d'autorisation | ✅ (production en B.4, texte de consentement en B.5, critères §7.4 en B.9) |
| Lot « Mise en bêta » (B.1 à B.9) | Voir ci-dessus | ⬜ |
| Test bêta (Medo, puis 2 ou 3 coachs) | Critères de réussite R1 à R10 (`docs/ROADMAP.md`) | ⬜ |

**V1 terminée quand :** le lot « Mise en bêta » est ✅, le test a duré au moins 4 semaines, les critères R1 à R10 sont mesurés et le bilan est écrit au Journal (critères de sortie de `docs/ROADMAP.md`). Cette règle remplace, depuis le 2026-12-05, les conditions « Phase N terminée quand » de l'historique ci-dessous.

---

# Backlog V2 — reports (à confirmer par les retours du test V1)

*(Non détaillé : chaque ligne sera découpée en tâches au lancement de la V2, dont le périmètre sera figé après le bilan V1. Source : décision de l'utilisateur du 2026-12-05.)*

| Élément reporté | Origine | Statut |
|---|---|---|
| Séquences 3.1b : liste paginée des inscrits, panneau « Séquences actives » de la vue d'ensemble, « Partir d'un Modèle » pour un e-mail, voir l'e-mail tel qu'envoyé, dupliquer une Séquence, modification en direct d'une Séquence active (admin) | Épic 3.1 | ⬜ |
| « Programmer l'envoi » d'une Campagne à une date et une heure de Paris | Épic 3.2 | ⬜ |
| Formulaire d'opt-in | Épic 2.2 (mis de côté le 2026-11-30) | ⬜ |
| Prise de rendez-vous native (calendrier de disponibilités, page de réservation publique, rappels ; visio et synchronisation selon le cadrage), remplace le lien externe de la V1 | Ancienne Phase 4 | ⬜ |
| Inscription libre (création de compte sans invitation) | Décision du 2026-12-05 | ⬜ |
| *(candidat)* Attribution lot 2 : détail par campagne, générateur de lien tracké | Épic 2.5 | ⬜ |
| Points mineurs ouverts au Journal : badges « Aperçu » de la barre latérale homonymes du bouton ; téléphone coupé en vue Mobile sur grand écran ; objet brut avec `{{prenom}}` au récapitulatif de l'étape Envoi ; course étroite de `claimBatch` (verrou `FOR SHARE`) ; ordre « Entrée dans la Séquence » / « Étiquette ajoutée » au même horodatage ; bandeau « déclencheur supprimé » jusqu'à la réactivation ; squelette de chargement sur le parcours d'une Séquence ; imports entre routes (`useQuizAutosave`, `SaveIndicator`, `PhoneFrame`) à déplacer dans `src/components/` ; E2E quiz public → Séquence ; nom de campagne long coupé à 375 px ; tableau Attribution en défilement horizontal sur mobile ; onglet « Modèles » de `/apercu/emails` | Journal (2026-11-30 à 2026-12-04) | ⬜ |
| Tout retour des testeurs jugé non bloquant pendant le test V1 | Test bêta | ⬜ |

**Plus tard (V3+, non détaillé) :** 2.4 Webinaire, 2.3 Challenge, formations et paiement (ancienne Phase 6), réseaux sociaux (5), blog (7), revente SaaS (dont RLS PostgreSQL, ADR 001). Voir `docs/ROADMAP.md`.

---

# Historique — Phases 1 à 3 (organisation par phases jusqu'au 2026-12-04)

> Conservé intact pour la traçabilité. Les tâches encore ouvertes ont été reprises dans le lot « Mise en bêta » (V1) ou dans le Backlog V2 ; un renvoi l'indique dans leur cellule de statut.

> **Phase 2 démarrée le 28/11/2026** (voir `docs/JOURNAL.md`, ligne du 28/11/2026 « Démarrage de la Phase 2 ») avant la validation formelle de la Phase 1 : tous ses épics sont livrés, seul manque l'import réel des 5 000 contacts par Medo. La Phase 1 reste ci-dessous, statuts inchangés, jusqu'à cette validation ; elle sera alors archivée dans `docs/phases/phase-1-backlog.md`. Un défaut révélé par l'import réel passe avant la suite de la Phase 2. Backlog de la Phase 2 : [en fin de fichier](#phase-2--lead-magnet-manager).

**Documents liés :** `docs/phases/phase-1-spec-technique.md` (schéma, API, sécurité), `docs/phases/phase-1-prd.md` (comportements, règles métier, écrans), `docs/phases/phase-1-plan-de-tests.md` (plan de tests) ; Phase 2 : `docs/phases/phase-2-prd.md` (spécification technique à produire par `architect`)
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
*Depuis le 2026-12-05 : remplacé par les critères de sortie de la V1 ; l'import réel est la tâche B.9 du lot « Mise en bêta ».*

*Pour toute tâche découverte manquante ou mal faite après le passage à la Phase 2, consigner l'écart dans `docs/JOURNAL.md` avant de revenir modifier ce backlog.*

---

# Phase 2 — Lead Magnet Manager

**Documents liés :** `docs/phases/phase-2-prd.md` (vision, épic 2.1 détaillé : règles, critères d'acceptation, hors périmètre), `docs/phases/phase-2-spec-technique.md` (spécification technique), `docs/adr/004-module-quiz.md`
**Ordre des épics (révisé le 2026-11-30, voir Journal) :** 2.1 Quiz (M/L, livré, recette en attente) → **2.5 Attribution (S/M, s'appuie sur les UTM collectés dès 2.1)** → 2.3 Challenge (L, dépend de l'envoi d'e-mails de la Phase 3). **2.4 Webinaire (M) est mis de côté le 2026-12-01** (reporté, à reprendre plus tard). **2.2 Formulaire d'opt-in (S) est mis de côté** (reporté, à reprendre plus tard ; réutilisera la page publique et l'écriture de 2.1). Les épics 2.1 et 2.5 sont découpés ; les autres le seront à leur démarrage.

## Épic 2.1 — Quiz
*(Ordre des lignes = ordre d'exécution. Agent responsable entre crochets.)*

| User story | Tâches | Statut |
|---|---|---|
| Préalable : fondations du module | [architect] Trancher les questions ouvertes de `phase-2-prd.md` §2.8 avec l'utilisateur (consignées au Journal) | ✅ |
| | [architect] ADR et spécification technique `docs/phases/phase-2-spec-technique.md` (inspiration : Leadora, lecture seule) : tables du quiz (contenu, profils, questions, réponses, **versions publiées**, participations, comptages anonymes) et du profil de marque, toutes avec `workspaceId` ; participation liée à sa version ; slug unique ; type d'Activité `quiz_completed` ; version du texte de consentement ; écriture depuis la page publique sans session via le service d'upsert existant ; limitation de débit par IP et par quiz, taille de requête bornée | ✅ |
| | [backend] Migration via `/migrate-db` (plan, confirmation de l'utilisateur, rollback dans `drizzle/rollbacks/`) : `0002_module_quiz`, 6 tables neuves ; le CHECK des types d'Activité autorisait déjà `quiz_completed` (aucune modification) | ✅ |
| En tant qu'admin, je veux définir le profil de marque de mon workspace | [backend] Lecture et mise à jour (nom affiché, logo, couleur principale), réservées à l'admin, validées par Zod | ✅ |
| | [frontend] Écran Paramètres > Profil de marque, avec aperçu de l'en-tête de la page publique | ✅ |
| En tant que coach, je veux gérer mes quiz | [backend] Liste des quiz du workspace (statut Brouillon / Publié / Archivé, indicateur « modifications non publiées », quiz terminés) ; dupliquer (nouveau brouillon sans participations) ; dépublier, archiver, restaurer (admin) ; supprimer (admin) avec calcul de l'impact annoncé, contacts et Activités conservés | ✅ |
| | [frontend] Vue d'ensemble Lead magnets réelle : liste et filtre par statut, actions avec confirmation (`DeleteConfirmationDialog`, impact affiché), bouton « Nouveau » vers le choix du type ; l'entrée de navigation perd son badge « aperçu » pour le quiz | ✅ |
| En tant qu'éditeur, je veux construire un quiz | [frontend] Coquille du constructeur en 5 étapes (Informations, Questions, Résultats, Capture, Publication), **enregistrement automatique**, aperçu ordinateur / mobile | ✅ |
| | [backend] + [frontend] Étape Informations : titre, introduction, slug proposé depuis le titre, unicité vérifiée | ✅ |
| | [backend] + [frontend] Étape Questions : ajouter, modifier, réordonner, supprimer questions et réponses (choix unique) ; chaque réponse rattachée à un profil | ✅ |
| En tant qu'éditeur, je veux rédiger les résultats | [backend] Profils : nom, priorité, titre et texte du résultat, Étiquette (existante ou créée sur place), appel à l'action (texte + lien `http(s)`) | ✅ |
| | [frontend] Étape Résultats, avec aperçu de la page de résultat (70/30) et explication de l'égalité (priorité puis ordre de définition) | ✅ |
| En tant qu'éditeur, je veux configurer la capture | [backend] + [frontend] Étape Capture : texte de l'écran, libellé du consentement (chaque modification = nouvelle version du texte), question facultative « Comment nous avez-vous connu ? » (activable, choix modifiables, « Autre ») | ✅ |
| En tant qu'éditeur, je veux publier mon quiz et partager son lien | [backend] Contrôles bloquants avant publication (`phase-2-prd.md` §2.4), chacun rattaché à son étape ; publier fige une version ; modifications non publiées sans effet sur le lien public jusqu'à republication ; création de l'Origine du quiz à la première publication | ✅ |
| | [frontend] Étape Publication : liste des problèmes avec lien vers l'étape, « Publier » / « Republier », lien public copiable, liens de partage par canal (Facebook, e-mail, WhatsApp, lien direct) avec UTM pré-remplis | ✅ |
| En tant que répondante, je veux passer le quiz sur mon téléphone | [frontend] Page publique mobile-first aux couleurs du profil de marque : accueil, une question à la fois, barre de progression, retour arrière, reprise après rechargement dans le même onglet ; brouillon, dépublié, archivé ou adresse inconnue : aucun contenu affiché | ✅ |
| | [backend] Lecture publique de la seule version publiée et du profil de marque ; participation liée à la version au démarrage ; comptage anonyme des visites (une par session) et des démarrages, avec UTM et référent ; limitation de débit par IP et par quiz | ✅ |
| En tant que répondante, je veux laisser mon e-mail et découvrir mon profil | [frontend] Écran de capture (prénom, e-mail, consentement distinct, facultatif et non coché, « Comment nous avez-vous connu ? »), erreurs en français, réponses conservées en cas d'échec ; page de résultat (titre, texte, bouton d'action) | ✅ |
| | [backend] Soumission : validation stricte (Zod, taille bornée, réponses = identifiants de la version concernée), profil recalculé côté serveur à partir des identifiants (majoritaire, égalité par priorité puis ordre de définition, aucun score accepté du navigateur), upsert par e-mail via le service de `POST /api/contacts`, origine = le quiz pour un nouveau contact, Étiquette du profil (`tag_added`), Activité `quiz_completed` (quiz, version, profil, questions et réponses affichées, « connu par », UTM, référent), consentement tracé si coché (date, source, version du texte), le tout dans une transaction ; anti-spam et limitation de débit | ✅ |
| En tant que coach, je veux lire les réponses d'une répondante sur sa fiche | [frontend] Entrée du fil « Quiz complété : <quiz> — profil <X> », dépliable (questions et réponses, « connu par », UTM), icône de la famille lead magnet | ✅ |
| En tant que coach, je veux mesurer ce que rapporte mon quiz | [backend] Statistiques scopées au workspace : visites, démarrages, terminés, taux de complétion, répartition par profil, origine du trafic (UTM, à défaut référent, à défaut « Lien direct ») | ✅ |
| | [frontend] Page Statistiques du quiz (graphiques SVG comme le tableau de bord), état vide avant le premier passage | ✅ |
| Qualité et sécurité | [qa] Tests Vitest : calcul du profil (majorité, priorité, ordre de définition, réponses manquantes, profil forgé ignoré), contrôles de publication, versions (modifications non publiées, participation liée à sa version), soumission (nouveau contact, contact existant non écrasé, consentement coché / non coché avec version, UTM et référent), suppression avec contacts conservés | ✅ |
| | [qa] Tests d'isolation : lecture, modification, statistiques et soumission ne franchissent jamais la frontière du workspace ; rôles viewer / editor / admin | ✅ |
| | [qa] Parcours Playwright : construire, publier, modifier sans republier puis republier un quiz, le passer sur une fenêtre mobile (360 px) avec rechargement en cours, retrouver le contact, son Étiquette et l'Activité dépliable, voir les statistiques ; limitation de débit et requête trop grosse ; checklist de `security.md` | ✅ |
| Refonte profils, points et capture (demande du 2026-11-29) | [architect] ADR 005 (proposée), spec Phase 2 révisée (§3 à §9 bis), PRD de phase révisé ; schéma Drizzle : `quiz_submissions.answer_ids` et `captured_at` (nullables, 2 CHECK, 1 index), migration non générée ; validation de l'utilisateur attendue | ✅ |
| | [backend] Migration `0003_quiz_capture` via `/migrate-db` (plan spec §9 bis : 2 colonnes, reprise `captured_at = completed_at`, 2 CHECK, index ; rollback `drizzle/rollbacks/quiz_capture.sql`) | ✅ |
| | [backend] Contenu v2 (`quiz-content.ts`) et schéma v1 figé (`quiz-content-v1.ts`), conversion v1 → v2 à la lecture ; écriture v2 seulement ; duplication avec remappage des `profilePoints` et des champs complémentaires | ✅ |
| | [backend] Moteur : points par profil (0 à 10), `pickProfile` (total, priorité, ordre), `profilePotential`, `validateCaptureInput`, `buildResultView` verrouillable, `buildScoreSnapshot` ; contrôles de publication révisés (6 étapes, nouveaux codes, spec §5) | ✅ |
| | [backend] Route publique : `complete` avec `contact` exigé ou refusé selon le mode, `answer_ids` figés ; nouvel événement `capture` (participation terminée non capturée, 24 h, délai 2 s, piège, débit `quiz-capture`, une seule capture) ; écriture CRM commune (prénom, nom, téléphone sans écraser ; champs complémentaires dans l'Activité) | ✅ |
| | [backend] Statistiques : terminés redéfinis, contacts capturés, taux de capture, colonne capturés dans l'origine du trafic ; metadata `quiz_completed` enrichi (points, champs complémentaires, moment, dates) | ✅ |
| | [frontend] Constructeur en 6 étapes (Informations, Profils, Questions, Résultats, Capture, Publication) : étape Profils avec potentiel ; points par profil sur chaque réponse ; listes forces / axes de progrès / recommandations ; étape Capture (moment, champs masqué / facultatif / obligatoire, 5 champs complémentaires) ; aperçu mobile dans un cadre de téléphone | ✅ |
| | [frontend] Page publique : trois modes de capture (avant, après facultatif avec « Non merci », après obligatoire avec déblocage), reprise après rechargement (`submissionId`, sans coordonnées), page de résultat avec listes ; fil d'activité (points, champs complémentaires) ; Statistiques (capturés, taux de capture) | ✅ |
| | [qa] Vitest : conversion v1 → v2 et non-régression du profil sur une version v1, points et départage, potentiel, contrôles de publication, validation des coordonnées et champs complémentaires, capture unique, capture refusée (autre session, expirée, mode avant), aucun contact sans capture ; isolation ; Playwright des trois modes sur 360 px | ✅ |
| Mode de calcul par plages de score (demande du 2026-11-30) | [architect] ADR 006 (proposée), spec Phase 2 et PRD de phase révisés ; contenu v2 étendu par champs avec défaut (`scoring`, `answer.points`, `profile.scoreRange`), aucune migration ; validation de l'utilisateur attendue sur 3 points (chevauchement, bornes, affichage du score) | ✅ |
| | [backend] Contenu : `scoring`, `points`, `scoreRange` avec défauts (`quiz-content.ts`), `upgradeQuizContentV1` complété, duplication par valeur ; moteur : `quizScoreBounds`, `pickProfileByRange`, `rangeCoverage`, `computeResult` (`totalScore` / `maxScore`), `buildResultView` (`score`), `toPublicContent` ; contrôles de publication du mode plages (`SCORE_ALL_ZERO`, `RANGE_MISSING`, `RANGE_INVALID`, `RANGE_GAP`), contrôles par points non appliqués en mode plages ; service public (profil selon le mode de la version, score renvoyé si affiché, recalculé à la capture) ; metadata `quiz_completed` (`scoringMode`, `totalScore`, `maxScore`) | ✅ |
| | [frontend] Étape Profils : choix du mode (deux cartes radio) ; étape Questions : champ « Points au score global » par réponse et rappel du score possible en mode plages ; étape Résultats : éditeur de plages (barre, de / à, « Répartir automatiquement », trous et chevauchements) et case « Afficher le score » ; potentiel masqué en mode plages ; aperçu et page publique « Votre score X / max » ; fil d'activité (« Score : X / max ») ; avertissements de l'étape Publication | ✅ |
| | [qa] Vitest : non-régression du mode profils (contenu v2 sans `scoring`, 27 combinaisons de la version v1), `pickProfileByRange` aux bornes et en cas de chevauchement (priorité puis ordre), couverture (trous, chevauchements, plage invalide, score minimum non nul), bascule de mode sans perte, contrôles par mode, score absent du contenu public, duplication ; isolation ; Playwright : quiz en mode plages sur 360 px (score affiché ou non, capture avant / après) | ✅ |
| Mise en service | Recréer le quiz « Talent Impact » de Medo dans le constructeur et le passer de bout en bout sur un téléphone (recette avec Medo) | ⬜ → V1, lot « Mise en bêta » B.9 |

**Critère de fin d'épic :** le quiz « Talent Impact » de Medo, recréé dans le constructeur et publié par son lien public, est passé sur un téléphone par une personne non connectée ; elle voit son profil après avoir laissé son e-mail, et sa fiche apparaît dans le CRM avec l'origine du quiz, l'Étiquette de son profil et l'Activité « Quiz complété » dépliable ; les statistiques du quiz comptent ce passage ; une modification non publiée ne change pas le lien public avant republication ; tous les critères d'acceptation de `phase-2-prd.md` §2.5 sont vérifiés par exécution.

---

## Épic 2.5 — Attribution (UTM)
*(Démarré le 2026-11-30 après mise de côté de 2.2. Spécification : `docs/phases/phase-2-prd.md` §3. Lot 1 = MVP rapide ; **lot 2 (coupable) = « détail par campagne » et « lien tracké »**, repérés « (lot 2) » ci-dessous, livrés en dernier et seulement si l'utilisateur les retient (PRD §3.8, §3.9 point 5) ; tout le reste est en « plus tard » du PRD §3.7. Ordre des lignes = ordre d'exécution.)*

| User story | Tâches | Statut |
|---|---|---|
| Préalable : cadrage | [architect] Faire valider par l'utilisateur les 5 points du PRD §3.9 (consignés au Journal) | ✅ |
| | [architect] ADR + spec (`phase-2-spec-technique.md`, nouvelle section) : fonction pure `resolveChannel` (UTM > référent > « connu par » > lien direct, alias, liste fermée de canaux) partagée entre statistiques, tableau, fil et filtre ; stockage du canal figé du contact (colonne ou table, `workspaceId` obligatoire, index pour le filtre et le décompte) ; reprise des contacts déjà capturés par un quiz (à partir du `metadata` de leur Activité `quiz_completed`) ; requêtes du tableau (période, fuseau de Paris) ; contrat de lecture sans nouveau chemin d'écriture (`POST /api/contacts` et upsert inchangés) ; migration à planifier via `/migrate-db` *(ADR 007 `docs/adr/007-attribution-canaux.md` et spec §9 ter et §11 rédigés le 2026-11-30, statut Proposée ; schéma Drizzle `contacts` modifié sans migration ; reste à faire valider les 3 points de l'ADR 007)* | ✅ |
| | [backend] Migration via `/migrate-db` (plan, confirmation, rollback dans `drizzle/rollbacks/`) selon la spec : `0004_attribution_canaux` (3 colonnes sur `contacts`, 2 CHECK, 1 index ; rollback `drizzle/rollbacks/attribution_canaux.sql`) | ✅ |
| En tant que coach, je veux que chaque contact arrivé par un lead magnet porte son canal d'arrivée | [backend] `resolveChannel` (pur, testé) ; normalisation (minuscules, sans accents, alias `fb`, `ig`, `wa`, `newsletter`, hôtes de réseaux) ; canal figé à la création du contact par le service d'upsert commun (jamais écrasé ensuite) ; `channel` ajouté au `metadata` de l'Activité `quiz_completed` (passage par un autre canal visible dans le fil, sans nouveau type d'Activité) | ✅ |
| | [backend] Reprise des contacts déjà capturés (migration de données) : canal calculé depuis le `metadata` de leur plus ancienne Activité `quiz_completed` ; contacts importés ou saisis à la main : aucun canal (« Non attribué ») ; script `npm run db:backfill-channel` écrit et testé (simulation `--dry-run` d'abord) ; **lancée sur `blm_dev` le 2026-12-01** : 1 contact mis à jour (Lien direct), 15 restent Non attribué ; second passage : 0 candidat | ✅ |
| | [frontend] Fiche contact : ligne « Canal » en lecture seule à côté de l'Origine ; fil d'activité : canal du passage dans le détail « Quiz complété » | ✅ |
| En tant que coach, je veux voir d'où viennent mes contacts et lesquels deviennent clients | [backend] Statistiques d'attribution scopées au workspace, période (même sélecteur que le tableau de bord) : par canal, visites, démarrages, terminés, contacts capturés (par passage) ; nouveaux contacts et clients (par premier canal du contact) ; (lot 2, non livré) détail par campagne (`utm_campaign`) ; « Origine du trafic » des statistiques d'un quiz alignée sur les canaux | ✅ |
| | [frontend] Page `/attribution` réelle (remplace la maquette `/apercu/attribution` ; l'entrée de navigation perd son badge « aperçu ») : tableau « Du canal au client » (barres comme la maquette), sélecteur de période du tableau de bord, détail par campagne, états vide et chargement ; **colonnes Rendez-vous, bloc « Publications » et données fictives retirés** | ✅ |
| En tant que coach, je veux filtrer mes contacts par canal | [backend] + [frontend] Filtre « Canal » dans la Liste (et segments enregistrés), combinable avec les filtres existants ; lien « Voir les contacts » depuis une ligne du tableau | ✅ |
| (lot 2) En tant que coach, je veux créer un lien tracké pour mon quiz | [frontend] Générateur de lien (canal, campagne, quiz publié à choisir) à partir de `tracked-link-builder.tsx` : UTM normalisés, aperçu du canal reconnu, copie ; nommage de campagne contrôlé (minuscules, tirets) ; réutilisation de `quiz-builder.ts` (`utm_campaign` par défaut = adresse du quiz) | ⬜ → Backlog V2 (candidat) |
| Qualité et sécurité | [qa] Vitest : `resolveChannel` (priorité, alias, casse et accents, valeur inconnue → Autre, référent interne ignoré, UTM absents), canal figé non écrasé par un second passage, contact existant sans canal, reprise des contacts existants, requêtes de période et bornes, cohérence des totaux du tableau avec les statistiques d'un quiz | ✅ |
| | [qa] Isolation : tableau, filtre et fiche ne franchissent jamais la frontière du workspace ; rôles viewer / editor / admin (lecture pour tous) | ✅ |
| | [qa] Playwright : passer un quiz par un lien `utm_source=facebook`, retrouver le contact avec le canal Facebook, le tableau, le filtre de la Liste, un second passage par un autre canal (canal du contact inchangé, Activité à jour) ; 360 px ; checklist de `security.md` | ✅ |

**Critère de fin d'épic :** un quiz partagé par un lien tracké Facebook puis par un lien WhatsApp est passé par deux personnes ; la page Attribution affiche pour chaque canal les visites, démarrages, terminés, contacts capturés, nouveaux contacts et clients de la période choisie, cohérents avec les statistiques du quiz ; chaque contact porte son premier canal sur sa fiche et dans le filtre de la Liste ; un contact qui repasse par un autre canal garde son premier canal et son passage est lisible dans son fil ; tous les critères d'acceptation de `phase-2-prd.md` §3.6 sont vérifiés par exécution.

---

## Suivi global de la Phase 2

| Épic | Statut global |
|---|---|
| 2.1 Quiz | 🟨 (livré et validé par QA ; refonte profils, points et capture livrée (ADR 005) ; mode de calcul par plages de score demandé le 2026-11-30, ADR 006 acceptée, livré et validé par QA ; reste la recette « Talent Impact » avec Medo sur téléphone) |
| 2.5 Attribution (UTM) | 🟨 (lot 1 livré et validé par QA ; reprise des contacts existants faite sur `blm_dev` le 2026-12-01 ; reste le lot 2 : détail par campagne et lien tracké, si retenu) |
| 2.4 Webinaire | ⏸ mis de côté le 2026-12-01 (reporté, à reprendre plus tard ; rien de supprimé) |
| 2.3 Challenge multi-jours | ⬜ (à détailler) |
| 2.2 Formulaire d'opt-in | ⏸ mis de côté le 2026-11-30 (reporté, à reprendre plus tard ; rien de supprimé) |

**Phase 2 terminée quand :** tous les épics ci-dessus sont ✅ (2.2 et 2.4 comprises : mise de côté n'est pas annulation, la phase ne se clôt qu'après sa reprise ou une décision explicite de l'utilisateur de la retirer du périmètre) et leurs critères d'acceptation (`docs/phases/phase-2-prd.md`) validés par Medo en conditions réelles.
*Depuis le 2026-12-05 : remplacé par les versions. 2.1 et 2.5 lot 1 sont en V1 ; 2.2 et 2.5 lot 2 au Backlog V2 ; 2.3 et 2.4 en V3+ (`docs/ROADMAP.md`).*

---

# Phase 3 — Email Marketing Automation

**Démarrée le 2026-12-01 avant la clôture de la Phase 2 (écart assumé, voir Journal).** **Documents liés :** `docs/phases/phase-3-prd.md` (règles, critères d'acceptation, hors périmètre), `docs/phases/phase-3-spec-technique.md` (à produire par `architect`).
**Ordre des épics :** 3.6 Fondations d'envoi (M) → 3.5 Conformité RGPD (M) → 3.2 Campagnes avec 3.3 minimal (L) = **lot 1** → 3.4 Statistiques (S/M) + 3.3 Modèles (S) = lot 2 → 3.1 Séquences (L) = lot 3.
**Lot 1 = plus petit lot utile :** envoyer une première newsletter à un groupe de contacts consentants, désinscription fonctionnelle. Les tâches repérées « (coupable) » peuvent être livrées après sans bloquer le lot.
*(Ordre des lignes = ordre d'exécution. Les statuts de tâche sont tous à ⬜ : rien n'est codé.)*

## Épic 3.6 — Fondations d'envoi

| User story | Tâches | Statut |
|---|---|---|
| Préalable : cadrage | [architect] Faire valider par l'utilisateur les 5 points du PRD de phase §9 (consignés au Journal) | ✅ |
| | [architect] ADR (envoi d'e-mails) et `phase-3-spec-technique.md` : vérifier la documentation Resend en vigueur (limites du plan, envoi groupé, clé d'idempotence, signature Svix des webhooks, adresses de test) ; transports simulé / réel limité / réel ; file d'envoi (lots ≤ 100, réessais, unicité par destinataire et message, plafonds jour et mois, étalement) ; exécution planifiée (fréquence selon le plan Vercel) ; tables (Expéditeur, Campagnes, messages, événements de webhook, consentements, désinscriptions), toutes avec `workspaceId` ; nouveaux types d'Activité (désinscription, consentement enregistré, adresse injoignable, clic) | 🟨 ADR 008 (Proposée) et spec rédigées le 2026-12-01 ; schéma Drizzle écrit, migration `0005` non générée ; 3 points à valider |
| | [backend] Migration via `/migrate-db` (plan, confirmation, rollback dans `drizzle/rollbacks/`) selon la spec | ✅ |
| | [devops] Prérequis de déploiement : compte et plan Resend, sous-domaine d'envoi vérifié (SPF, DKIM, DMARC), variables (clé, secret de webhook, mode, liste d'autorisation, secret de la tâche planifiée) dans `.env.example` et Vercel, URL du webhook déclarée, tâche planifiée, ajout à `/deploy-checklist` ; **fait le 2026-12-02** : clé Resend valide (accès complet), domaine `impulsiondigitale.net` vérifié (eu-west-1), expéditeur `contact@impulsiondigitale.net`, message de test reçu en boîte de réception ; **reste** : clé « accès à l'envoi » seule pour la production, webhook (vrai secret) avec URL publique, SPF/DKIM/DMARC à contrôler, variables Vercel | 🟨 → V1, lot « Mise en bêta » B.2 et B.4 (Coolify au lieu de Vercel, ADR 010) |
| En tant qu'admin, je renseigne mon Expéditeur | [backend] Lecture et mise à jour (nom affiché, adresse de réponse, raison sociale, adresse postale), réservées à l'admin, validées par Zod | ✅ |
| | [frontend] Paramètres > Expéditeur ; état « incomplet » qui bloque l'envoi avec renvoi vers cet écran | ✅ |
| En tant que coach, je veux que l'envoi soit sûr et reprenable | [backend] Service d'envoi avec transports simulé (message rendu conservé) / réel limité / réel, repli simulé sans clé | ✅ |
| | [backend] File d'envoi et exécuteur protégé par secret : lots, cadence, réessais, échec définitif visible, aucun double envoi, plafond et étalement | ✅ |
| | [backend] Route `/api/webhooks/resend` : corps brut, signature vérifiée avant tout traitement (400 sinon), horodatage borné, idempotence, limitation de débit ; événements délivré, rebond, plainte, échec | ✅ |
| Qualité et sécurité | [qa] Vitest : mode simulé sans réseau, liste d'autorisation, lots et unicité en cas de relance, réessais, plafond, webhook (signature absente / invalide, rejeu, message inconnu) ; isolation ; aucune donnée personnelle dans les journaux ; checklist de `security.md` | ✅ |

**Critère de fin d'épic :** tous les critères du PRD de phase §3.3 vérifiés par exécution ; un envoi de test réel à une adresse Resend de test est reçu en préproduction et son événement de webhook est appliqué une seule fois.

## Épic 3.5 — Conformité RGPD

| User story | Tâches | Statut |
|---|---|---|
| En tant que coach, je veux savoir qui a consenti | [backend] Règle d'éligibilité unique (consentement valide, non désinscrit, non injoignable) appliquée par le service d'envoi ; état de consentement calculé et preuve conservée (date, source, version du texte) ; historique des changements | ✅ |
| | [frontend] Fiche contact : bloc Consentement et Activités associées ; filtre « Consentement » dans la Liste et les Segments | ✅ |
| En tant que destinataire, je veux me désinscrire en un clic | [backend] Lien signé par contact et workspace ; page publique sans connexion (confirmation, « Se réabonner ») ; en-têtes `List-Unsubscribe` et `List-Unsubscribe-Post` ; effets : Désinscrit, Activité, arrêt des envois en attente et des Séquences, idempotent, réponse identique pour un lien invalide, limitation de débit | ✅ |
| | [frontend] Pages publiques de désinscription et de réabonnement, mobile d'abord, en français | ✅ |
| | [backend] Rebond définitif → Injoignable, plainte → Désinscrit (via webhook), Activités tracées | ✅ |
| | [backend] Pied de page légal automatique (identité de l'Expéditeur, raison de la réception, lien de désinscription), non supprimable | ✅ |
| En tant qu'admin, je veux utiliser ma base importée | [backend] + [frontend] Action groupée admin « Enregistrer un consentement attesté » (sur sélection ou tous les résultats du filtre) : texte d'attestation, source « Import attesté », une Activité par contact ; refus pour éditeur et lecture seule ; un Désinscrit ne peut pas être remis « valide » | ✅ |
| | [backend] Revue du texte de consentement par défaut du quiz (promesse d'e-mails marketing, identité, désinscription) en nouvelle version ; décision de l'utilisateur sur les contacts déjà capturés | ⬜ → V1, lot « Mise en bêta » B.5 |
| | [frontend] Emails > Vue d'ensemble : panneau « Consentement et désinscription » réel | ✅ |
| Qualité et sécurité | [qa] Vitest : chaque état exclu, désinscription (idempotence, lien falsifié, autre workspace), rebond, plainte, réabonnement par nouveau consentement, case décochée sans effet, attestation (rôles) ; isolation ; Playwright : désinscription depuis un message simulé | ✅ |

**Critère de fin d'épic :** tous les critères du PRD de phase §4.5 vérifiés par exécution ; aucun chemin ne permet d'envoyer à un contact non éligible.

## Épic 3.2 — Campagnes ponctuelles (avec 3.3 minimal)

| User story | Tâches | Statut |
|---|---|---|
| En tant qu'éditeur, je veux rédiger une newsletter | [frontend] Liste des Campagnes réelle (statuts, états vide / chargement / erreur) et éditeur par blocs (titre, texte, bouton, séparateur, logo du Profil de marque), objet et texte d'aperçu, mise en page de marque unique, aperçu ordinateur et mobile | ✅ |
| | [backend] Campagne en brouillon (contenu validé par Zod, liens `http(s)`, rendu React Email sans HTML exécutable), variable prénom avec valeur de remplacement | ✅ |
| | [backend] + [frontend] E-mail de test à soi-même (« [TEST] », pied de page inclus, sans Activité ni statistique ; simulé : affiché à l'écran) | ✅ |
| En tant qu'admin, je veux choisir à qui j'écris | [backend] Ciblage : Segment, Étiquette(s) (« l'une au moins »), sélection fixe de contacts, tous les éligibles ; résolution des destinataires et des exclus par motif (éligibilité de 3.5) | ✅ |
| | [frontend] Étape Destinataires de l'éditeur : choix du mode, récapitulatif « N destinataires, M exclus et pourquoi », liste des exclus ; contact seul non éligible refusé avec son motif | ✅ |
| | [frontend] Liste des contacts : action groupée « Envoyer une campagne » (sélection ou tous les résultats du filtre, crée un brouillon à liste fixe) ; fiche contact : « Ajouter à une campagne » (brouillon) dans « Plus d'actions », **aucun bouton d'envoi direct** (coupable pour ce dernier) | ✅ |
| En tant qu'admin, je veux envoyer et suivre | [backend] Lancement : contrôles bloquants (objet, contenu, liens, Expéditeur), figement du contenu et des destinataires, mise en file, refus d'un second lancement, annulation du reste, « Renvoyer les échecs », Activité `email_sent` par message (par lots) | ✅ |
| | [frontend] Écran de confirmation (décompte), page d'une Campagne (avancement, étalement par plafond, échecs, exclus), statut « simulé » | ✅ |
| En tant que coach, je veux rééditer une newsletter | [backend] + [frontend] Dupliquer une Campagne (contenu repris, destinataires figés non repris) | ✅ |
| | [backend] + [frontend] (coupable) Programmer l'envoi à une date et une heure de Paris | ⬜ → Backlog V2 |
| Qualité et sécurité | [qa] Vitest : ciblages, décompte égal aux messages créés, aucun exclu servi, figement, annulation, reprise sans doublon, variable prénom, rôles (l'éditeur ne lance pas d'envoi) ; isolation ; Playwright : rédiger, tester, envoyer en mode simulé à un Segment puis à une sélection de 1, retrouver l'Activité sur la fiche, se désinscrire ; checklist de `security.md` | ✅ |

**Critère de fin d'épic (lot 1) :** une newsletter est rédigée, testée, envoyée à un Segment de contacts consentants, puis à un seul contact par la Liste ; les exclus sont expliqués, la désinscription fonctionne, chaque envoi apparaît sur la fiche ; tous les critères du PRD de phase §5.5 (hors Modèles) vérifiés par exécution.

## Épic 3.4 — Statistiques d'engagement

| User story | Tâches | Statut |
|---|---|---|
| En tant que coach, je veux savoir ce qui est lu et cliqué | [backend] Événement clic du webhook, comptage par destinataire unique, Activité `email_clicked` (une fois par contact et Campagne), liens les plus cliqués ; réglage « Mesurer les ouvertures » (désactivé par défaut, « indicatif ») | ✅ |
| | [backend] Agrégats scopés au workspace par Campagne et par période (envoyés, délivrés, clics, désinscriptions, rebonds ; taux sur les délivrés, « — » si dénominateur nul) | ✅ |
| | [frontend] Emails > Vue d'ensemble réelle (indicateurs, graphique des 12 semaines, sélecteur de période du tableau de bord) et détail d'une Campagne | ✅ |
| Qualité et sécurité | [qa] Vitest : rejeu d'événements, unicité des clics, ouvertures absentes par défaut, dénominateur nul, totaux cohérents ; isolation | ✅ |

**Critère de fin d'épic :** tous les critères du PRD de phase §6.3 vérifiés par exécution.

## Épic 3.3 — Modèles réutilisables (bibliothèque)

| User story | Tâches | Statut |
|---|---|---|
| Préalable *(tâches ajoutées le 2026-12-02, voir Journal)* | [architect] Conception : ADR 008 amendement du 2026-12-02 (§18) et `phase-3-spec-technique.md` §12 (table `email_templates`, colonne `email_campaigns.template_id`, services, écrans, tests) ; 5 points validés par l'utilisateur le 2026-12-03 (spec §12.7) | ✅ |
| | [backend] Schéma Drizzle et migration `0006_modeles_emails` via `/migrate-db` (plan, confirmation, rollback `drizzle/rollbacks/modeles_emails.sql`) selon la spec §12.6 | ✅ (appliquée sur `blm_dev` et `blm_test` le 2026-12-03) |
| En tant que coach, je veux réutiliser une mise en page | [backend] Enregistrer une Campagne comme Modèle, utiliser un Modèle, compter ses utilisations ; renommer, supprimer (admin, détache les Campagnes sans les modifier) — spec §12.3 | ✅ |
| | [frontend] Emails > Modèles réel (direction de la maquette, sans catégorie « Transactionnel » ni « Nouveau modèle ») ; « Enregistrer comme Modèle » sur une Campagne ; choix d'un Modèle à la création d'une Campagne — spec §12.4 | ✅ |
| Qualité et sécurité | [qa] Vitest et isolation ; Playwright : enregistrer puis réutiliser un Modèle | ✅ |
| Modèles de départ *(tâches ajoutées le 2026-12-03 à la demande de l'utilisateur, voir Journal)* | [architect] Conception : ADR 008 amendement du 2026-12-03 (§19) et `phase-3-spec-technique.md` §12 bis (contenu des 7 Modèles, garde-fou, écrans, tests) ; aucune migration | ✅ |
| En tant que coach, je veux partir d'un e-mail déjà rédigé | [backend] `src/server/email/starter-templates.ts` : les 7 Modèles de départ (constantes typées, clés `starter:…`) — spec §12 bis.1 et §12 bis.5 | ✅ |
| | [backend] `createCampaignFromStarterAction({ starterKey })` (`write`, brouillon copié, `template_id` nul, journal `email.starter.used`) — spec §12 bis.2 | ✅ |
| | [backend] Garde-fou « emplacement à remplacer » : `src/lib/email-placeholders.ts`, ajouté à `launchIssues` (bloquant) et à `draftIssues` (liste des problèmes) ; e-mail de test non bloqué — spec §12 bis.3 | ✅ |
| | [backend] Typographie française : `cleanPunctuation` (`src/lib/email-variables.ts`) ne retire plus l'espace devant `; : ! ?` (seulement devant `,` et `.`) ; test mis à jour — validé par l'utilisateur le 2026-12-03 (spec §12 bis.7) | ✅ |
| | [frontend] Section « Modèles de départ » dans Emails > Modèles ; Modèles de départ dans le dialogue « Nouvelle campagne » (toujours ouvert) ; aide « lien à remplacer » sous l'adresse d'un bouton — spec §12 bis.4 | ✅ |
| Qualité et sécurité | [qa] Vitest : chaque Modèle de départ valide et rendu sans erreur, garde-fou et parité client/serveur, action et rôles ; Playwright : utiliser un Modèle de départ, voir les emplacements à remplacer, corriger, envoyer en simulé — spec §12 bis.6 | ✅ |
| Aperçu d'un Modèle *(tâches ajoutées le 2026-12-03 à la demande de l'utilisateur, voir Journal ; option prévue par la spec §12.4)* | [backend] `previewTemplateAction` : rend un Modèle du workspace ou un Modèle de départ via le rendu existant, avec un prénom d'exemple, **sans aucune écriture** (droit `read`, workspace du contexte) | ✅ |
| | [frontend] Bouton « Aperçu » sur chaque carte (Modèles de départ et Vos Modèles), dialogue ordinateur / mobile, bouton « Utiliser ce Modèle » dans le dialogue (éditeur, admin) ; aucun brouillon créé à l'ouverture | ✅ |
| | [qa] Vitest (aucune écriture, isolation, rôles) ; Playwright : ouvrir l'aperçu ne crée aucune Campagne, « Utiliser ce Modèle » en crée une | ✅ |

**Critère de fin d'épic :** un Modèle enregistré depuis une Campagne sert à en créer une autre ; critères du PRD de phase §5.5 (Modèles) vérifiés. **Ajout du 2026-12-03 :** un Modèle de départ sert à créer un brouillon qui ne peut pas être envoyé tant qu'un emplacement ou un lien à remplacer subsiste.

## Épic 3.1 — Séquences automatisées

*(Tâches précisées le 2026-12-03 d'après l'ADR 009 et la spec §13, voir Journal. Deux sous-lots : **3.1a** = plus petit lot utile, couvre tous les critères du PRD §7.4 ; **3.1b** = confort.)*

| User story | Tâches | Statut |
|---|---|---|
| Préalable | [architect] Conception du moteur : ADR 009 (Accepté le 2026-12-03, 6 points validés) et `phase-3-spec-technique.md` §13 (4 tables, colonnes additives de `email_messages`, déclencheurs dans la transaction de l'événement, horloge `dueAtSql`, ordonnanceur avant l'exécuteur, versions du contenu envoyé, sorties, pause sans rafale, abandon au-delà de 7 jours, rôles, tests, migration `0007`) | ✅ |
| | [backend] **3.1a** Schéma Drizzle (`src/db/schema/email-sequences.ts`, `email-messages.ts`, constantes) puis migration `0007_sequences_emails` via `/migrate-db` (plan, confirmation, rollback `drizzle/rollbacks/sequences_emails.sql`, contrôles après migration) — spec §13.1 et §13.9 ; **seulement après validation de l'ADR 009** | ✅ (appliquée sur `blm_dev` et `blm_test` le 2026-12-03) |
| En tant que coach, je veux créer une Séquence | [backend] **3.1a** Schémas Zod, service `email-sequences.ts` et Server Actions : CRUD de Séquence et de ses e-mails, limites (50 Séquences, 20 e-mails), modification seulement en brouillon ou en pause, versions (`revision`), activation avec contrôles bloquants (`activationIssues`, dont emplacements à remplacer) et avertissements, pause, suppression ; droits `write` / `send` / `delete` — spec §13.2 à §13.4 | ✅ |
| | [frontend] **3.1a** Emails > Séquences (liste), parcours d'une Séquence (déclencheur, heure, e-mails et attentes, statistiques par e-mail, inscriptions par statut et motif, dialogue d'activation, bandeaux « active » et « déclencheur supprimé »), éditeur d'un e-mail réutilisant l'éditeur de blocs (composants déplacés dans `src/components/emails/`) ; jamais le mot « étape » dans l'interface — spec §13.6 | ✅ |
| En tant que coach, je veux que l'événement inscrive le contact | [backend] **3.1a** `sequence-enrollment.ts` : inscription dans la transaction de l'événement (`addTagToContact`, `bulkAddTag`, `writeCaptureInTx` pour l'Étiquette du profil et le quiz terminé), unique en base, seulement dans une Séquence active ; `after()` pour le premier e-mail ; Activités `sequence_entered` — spec §13.5 | ✅ |
| | [backend] **3.1a** `sequence-clock.ts` et `sequence-scheduler.ts` branchés dans `dispatchEmails` : échéance en jours à heure fixe de Paris, éligibilité à chaque e-mail (sortie tracée), un seul e-mail en file par inscription, abandon tracé au-delà de 7 jours, fin de parcours ; exécuteur : file commune Campagnes + Séquences, Séquences prioritaires sous plafond, version figée à la première réclamation, Activité `email_sent` avec Séquence et e-mail — spec §13.3 et §13.5 | ✅ |
| | [backend] **3.1a** Sorties et pauses : désinscription et plainte (`withdrawConsentInTx`), rebond définitif (webhook), suppression d'Étiquette ou de quiz déclencheur → Séquence en pause signalée (`deleteTag`, `deleteQuiz`, impact annoncé dans leurs dialogues) ; Activités `sequence_exited` ; libellés et rendu du fil de la fiche contact | ✅ |
| | [backend] + [frontend] **3.1a** Statistiques par e-mail de Séquence (`getSequenceEngagement`, mêmes définitions que 3.4) et décomptes d'inscrits dans la liste | ✅ |
| | [backend] + [frontend] **3.1a** Correctif (défaut du lot 1, voir Journal du 2026-12-03) : l'objet d'une Activité `email_sent` s'affiche sur la fiche contact (l'exécuteur l'écrit dans `content`, la fiche le lit dans `metadata.subject`) ; même règle pour les e-mails de Séquence ; test | ✅ |
| | [backend] + [frontend] **3.1b** Liste paginée des inscrits ; panneau « Séquences actives » réel de la vue d'ensemble ; « Partir d'un Modèle » pour un e-mail ; « voir l'e-mail tel qu'envoyé » ; dupliquer une Séquence ; modification en direct d'une Séquence active (admin) si l'utilisateur la veut | ⬜ → Backlog V2 |
| Qualité et sécurité | [qa] **3.1a** Vitest avec horloge simulée (délais J0/J2/J5, changement d'heure, désinscription au jour 3, sans consentement : inscrit puis sorti, pause et reprise sans rafale, abandon au-delà de 7 jours, modification en pause, une seule entrée, contacts antérieurs non inscrits, priorité sous plafond, version figée) ; suppressions en cascade (Séquence, workspace, contact) ; rôles ; isolation ; Playwright : quiz terminé → premier e-mail simulé → suite → désinscription — spec §13.7 | ✅ |
| Ergonomie du module *(tâche ajoutée le 2026-12-04 à la demande de l'utilisateur, voir Journal)* | [frontend] Navigation par onglets du module Emails, comme l'aperçu validé : Vue d'ensemble · Séquences · Campagnes · Modèles · Consentement ; suppression des retours « ← Emails » et des boutons de navigation en en-tête ; une action principale par onglet ; pages de détail avec retour vers leur liste ; composant `SectionTabs` partagé ; E2E mis à jour | ✅ |

**Critère de fin d'épic :** un quiz terminé avec consentement déclenche une Séquence de trois e-mails (J0, J2, J5) qui s'arrête à la désinscription ; critères du PRD de phase §7.4 vérifiés par exécution (sous-lot 3.1a). Le sous-lot 3.1b ne conditionne pas ces critères.

---

## Suivi global de la Phase 3

| Épic | Statut global |
|---|---|
| 3.6 Fondations d'envoi | 🟨 (codé et validé par QA, mode simulé ; reste l'envoi réel de bout en bout par l'application, les prérequis de déploiement et le vrai webhook) |
| 3.5 Conformité RGPD | 🟨 (codé et validé par QA ; reste la revue du texte de consentement du quiz et l'attestation de la base de Medo) |
| 3.2 Campagnes ponctuelles (avec 3.3 minimal) | 🟨 (codé et validé par QA, mode simulé ; « Programmer l'envoi » reporté ; reste l'envoi réel de bout en bout) |
| 3.4 Statistiques d'engagement | 🟨 (codé et validé par QA ; reste à vérifier les clics avec de vrais événements Resend en préproduction : webhook public + vrai secret) |
| 3.3 Modèles réutilisables | ✅ (Modèles enregistrés, 7 Modèles de départ avec garde-fou, aperçu sans brouillon ; validé par QA le 2026-12-03 : Vitest 1518, Playwright 147) |
| 3.1 Séquences automatisées | 🟨 (sous-lot 3.1a livré et validé par QA le 2026-12-04, navigation par onglets du module faite ; restent le sous-lot 3.1b et la validation des critères §7.4 par Medo) |

**Phase 3 terminée quand :** tous les épics ci-dessus sont ✅ et leurs critères d'acceptation (`docs/phases/phase-3-prd.md`) validés par Medo en conditions réelles (envoi réel depuis le domaine vérifié). Écart assumé : démarrée avant la clôture de la Phase 2 (Journal du 2026-12-01).
*Depuis le 2026-12-05 : remplacé par les versions. 3.6, 3.5, 3.2 (sans « Programmer l'envoi »), 3.3, 3.4 et 3.1a sont en V1, leurs « reste » repris dans le lot « Mise en bêta » ; 3.1b et « Programmer l'envoi » au Backlog V2.*
