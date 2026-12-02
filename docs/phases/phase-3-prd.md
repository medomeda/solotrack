# PRD — Phase 3 : Email Marketing Automation

**Statut :** rédigé le 01/12/2026 par l'agent `product`, **à valider par l'utilisateur** (points du §9). Démarrage anticipé de la Phase 3, la Phase 2 n'étant pas close (Journal du 01/12/2026).
**Documents liés :** `docs/PRD.md` (§3 le contact colonne vertébrale, §6 contrats : « les tags et étapes du pipeline déclenchent les séquences », §7 vocabulaire, §8 RGPD), `docs/ROADMAP.md` (Phase 3), backlog dans `docs/TASKS.md`. À produire par l'agent `architect` : ADR et `docs/phases/phase-3-spec-technique.md`.
**Références (non normatives) :** l'aperçu à données fictives `src/app/apercu/emails/` et `src/mocks/emails.ts` (vue d'ensemble avec consentement, séquences et parcours d'une séquence, campagnes, modèles), direction visuelle validée par l'utilisateur. En cas d'écart, **ce document fait foi** (§8).
**Vocabulaire :** aucun terme concurrent de `docs/PRD.md` §7. Termes **nouveaux proposés** (à ajouter au §7 seulement sur demande explicite de l'utilisateur) : **Campagne** (envoi ponctuel), **Séquence** (suite d'e-mails automatiques), **Modèle** (mise en page réutilisable), **Désinscrit**, **Injoignable** (adresse qui rebondit), **Expéditeur**, **Destinataire**. Le mot « Segment » garde son sens actuel (filtre enregistré).

---

## 1. Vision de la Phase 3

Jusqu'ici la plateforme **capte** (Phase 1 CRM, Phase 2 Quiz) mais ne peut pas **écrire** aux contacts capturés. La Phase 3 ajoute le module qui consomme le CRM (PRD §3) : envoyer un e-mail à un ensemble de contacts choisis par Segment, puis, plus tard, automatiquement à la suite d'un événement CRM, **dans le respect du consentement**.

Principe directeur : **on n'envoie jamais à quelqu'un qui n'a pas dit oui, et on cesse dès qu'il dit non.** L'éligibilité (§4) est une règle du serveur, appliquée à chaque envoi, que personne (même l'admin) ne contourne depuis l'interface.

| Épic | Objectif | Taille | Statut de cadrage |
|---|---|---|---|
| 3.6 Fondations d'envoi *(épic ajouté, voir §7)* | Envoyer réellement et sans risque : expéditeur, clés, domaine, file d'envoi, mode simulé, webhooks signés | M | Détaillé |
| 3.5 Conformité RGPD | Consentement lisible et prouvé, désinscription en un clic, exclusion automatique des rebonds et plaintes | M | Détaillé |
| 3.2 Campagnes ponctuelles | Écrire une campagne, la tester, l'envoyer à un Segment, suivre l'envoi (inclut le **minimum** de 3.3 : une mise en page de marque et « Dupliquer ») | L | Détaillé |
| 3.4 Statistiques d'engagement | Clics, désinscriptions, rebonds par campagne et vue d'ensemble | S/M | Détaillé |
| 3.3 Modèles réutilisables | Bibliothèque de Modèles enregistrés | S | Détaillé |
| 3.1 Séquences automatisées | Suites d'e-mails déclenchées par l'Étiquette ajoutée ou le quiz terminé | L | Détaillé |

**Objectif MVP de l'utilisateur :** aller vite vers un outil utilisable. Le **lot 1** (§7) suffit à envoyer une première newsletter légale à un Segment.

---

## 2. Utilisateurs et parcours

| Qui | Accès | Ce qu'il fait |
|---|---|---|
| **Admin** | Connecté | Tout ce que fait l'éditeur, plus : **lancer un envoi**, renseigner l'Expéditeur, régler le plafond d'envoi, enregistrer un consentement attesté, supprimer une Campagne |
| **Éditeur** | Connecté | Rédiger une Campagne ou une Séquence, envoyer un e-mail de test, dupliquer, consulter les statistiques ; **ne lance pas d'envoi réel** (recommandation, §9 point 5) |
| **Lecture seule** | Connecté | Consulter Campagnes, Séquences, statistiques et consentements ; aucun envoi, même de test |
| **Destinataire** | **Public, non connecté** | Lit l'e-mail, clique, **se désinscrit** depuis le lien du pied de page ou le bouton « Se désabonner » de sa messagerie. N'est jamais un utilisateur de la plateforme |

**A. Préparer l'Expéditeur (admin, une fois).** Paramètres > Expéditeur : nom affiché, adresse de réponse, identité légale (raison sociale, adresse postale). Tant qu'ils sont incomplets, tout envoi réel est refusé. Le domaine d'envoi (SPF, DKIM) est un prérequis de déploiement (§4.3), pas un réglage de l'utilisateur au MVP.

**B. Écrire une Campagne (éditeur ou admin).** Emails > Campagnes > Nouvelle campagne : objet, texte d'aperçu, contenu par blocs (§5), choix du Segment, aperçu ordinateur / mobile, **e-mail de test** à soi-même.

**Campagne ou Séquence ?** Une **Campagne** est un envoi ponctuel, manuel et daté vers un groupe choisi au moment de l'envoi (la newsletter de décembre, l'annonce d'un atelier). Une **Séquence** est une suite automatique de messages espacés dans le temps, déclenchée par un événement du CRM et déroulée pour chaque contact à partir de son propre déclencheur (3 e-mails de bienvenue à J0, J2 et J5 après un quiz).

**C. Envoyer (admin).** Écran de confirmation : « 214 destinataires, 17 exclus (désinscrits 3, consentement inconnu 12, injoignables 2) ». « Envoyer » fige le contenu et la liste des destinataires. L'envoi progresse en arrière-plan ; la page de la Campagne montre l'avancement et les échecs.

**D. Se désinscrire (destinataire).** Un clic dans le pied de page → page publique de confirmation, sans connexion ni formulaire ; lien « Se réabonner » en cas d'erreur.

**E. Mesurer (coach).** Par Campagne : envoyés, délivrés, clics, désinscriptions, rebonds ; sur la fiche contact : Activités d'envoi et de clic.

**F. Automatiser (coach, lot 3).** Créer une Séquence : déclencheur, e-mails, délais ; l'activer ; suivre qui y est inscrit et ce que chaque e-mail produit.

**Interdit (décision de l'utilisateur) :** aucun envoi depuis les boutons « Écrire / Appeler » de la fiche contact. Les communications passent par les Campagnes et les Séquences.

---

## 3. Épic 3.6 — Fondations d'envoi

### 3.1 Règles

| Règle | Comportement |
|---|---|
| Fournisseur | Resend + React Email (CLAUDE.md §4). Clé et secret de webhook en variables d'environnement, jamais en base ni dans une variable `NEXT_PUBLIC_*` |
| Trois modes de transport | **Simulé** (défaut en local et en test : aucun appel à Resend ; le message rendu est conservé et consultable, l'envoi est marqué « simulé »), **Réel limité** (hors production : seules les adresses d'une liste d'autorisation reçoivent un e-mail, les autres sont simulées), **Réel** (production). Le mode réel exige une variable explicite ; l'absence de clé fait retomber en simulé, jamais en erreur silencieuse |
| Expéditeur | Un **domaine d'envoi vérifié** pour toute la plateforme au MVP (sous-domaine dédié recommandé, ex. `mail.<domaine>`). Chaque workspace choisit un **nom affiché** et une **adresse de réponse** (adresse libre, ex. Gmail de Medo) ; l'adresse d'envoi technique est sur le domaine vérifié. Domaine propre à chaque workspace : revente, hors MVP |
| Envoi bloqué si | Expéditeur incomplet, domaine non vérifié (production), plafond atteint, contenu sans lien de désinscription (impossible : pied de page automatique) |
| File d'envoi | Un envoi passe toujours par une file : jamais d'envoi dans la requête de l'utilisateur. Lots d'au plus 100 messages (envoi groupé de Resend), cadence respectant la limite de débit de l'API, **reprise sur erreur** : réessais avec attente croissante (3 tentatives) pour les erreurs temporaires (limite de débit, indisponibilité), échec définitif visible pour les autres. Un même message n'est **jamais envoyé deux fois** (clé d'idempotence par destinataire et par message, plus unicité en base) |
| Plafond d'envoi | Plafond **par jour** et **par mois** par workspace, fixé par la plateforme selon le plan Resend souscrit (valeurs en configuration, **à vérifier sur la grille Resend en vigueur avant la spécification**). Défaut volontairement bas (**500 par jour**) pour une **montée en charge** du domaine neuf. Au-delà, la file **étale** l'envoi sur les jours suivants et la page de la Campagne l'indique (« 1 200 envoyés sur 4 400, reprise demain ») ; rien n'est perdu |
| Webhooks Resend | Route dédiée `src/app/api/webhooks/resend/route.ts` (jamais une Server Action) : corps **brut**, **signature vérifiée avant tout traitement** (Resend signe via Svix : identifiant, horodatage, signature), signature absente ou invalide → 400 sans effet de bord, horodatage trop ancien refusé, traitement **idempotent** (le même événement reçu deux fois n'est appliqué qu'une fois), limitation de débit. Événements du lot 1 : délivré, rebond, plainte, échec ; clic au lot 2 |
| Données dans les journaux | Aucune adresse e-mail ni contenu de message dans les journaux de production |

### 3.2 Prérequis de déploiement (agent `devops`, checklist `/deploy-checklist`)

Compte Resend au plan adapté à la base (la base visée dépasse largement le palier gratuit : **à vérifier**) ; sous-domaine d'envoi vérifié (SPF, DKIM, DMARC en observation) ; clé d'API et secret de webhook en variables Vercel et dans `.env.example` ; URL du webhook déclarée chez Resend ; tâche planifiée qui vide la file (sa fréquence dépend du plan Vercel, à confirmer par `architect`) protégée par un secret ; adresses de test Resend utilisées en E2E (livré, rebond, plainte) sans envoi réel.

### 3.3 Critères d'acceptation (3.6)

- [ ] Sans configuration, l'application envoie en mode simulé : aucun appel réseau vers Resend, message rendu consultable, marqué « simulé »
- [ ] En mode réel limité, un destinataire hors liste d'autorisation n'est jamais contacté
- [ ] Envoi refusé tant que l'Expéditeur est incomplet, avec un message en français qui renvoie à Paramètres > Expéditeur
- [ ] Un envoi à 250 destinataires est découpé en lots, chaque destinataire reçoit **un seul** message même si le traitement est relancé ou interrompu en cours (testé)
- [ ] Une erreur temporaire de Resend est réessayée ; une erreur définitive laisse un échec visible et n'arrête pas les autres destinataires
- [ ] Le plafond journalier est respecté ; le reliquat part le jour suivant
- [ ] Webhook : signature invalide ou absente → 400 sans aucun effet ; même événement deux fois → un seul effet ; événement d'un message inconnu → ignoré sans erreur
- [ ] Aucun secret dans le code, le navigateur ou les journaux ; `.env.example` à jour

---

## 4. Épic 3.5 — Conformité RGPD

### 4.1 Éligibilité : qui peut recevoir quoi (règle unique du serveur)

Un contact est **destinataire** d'un message marketing (Campagne ou Séquence) **si et seulement si** toutes les conditions sont vraies **au moment de l'envoi** :

1. **Consentement valide** : un consentement marketing explicite est enregistré (date, source, version du texte quand elle existe) et n'a pas été retiré ;
2. **Pas Désinscrit** ;
3. **Pas Injoignable** (rebond définitif) ni auteur d'une plainte pour spam ;
4. adresse e-mail valide.

| État affiché | Définition | Reçoit ? |
|---|---|---|
| Consentement valide | Consentement explicite tracé, jamais retiré | Oui |
| Consentement inconnu | Aucun consentement tracé (import, saisie manuelle, case du quiz décochée) | **Non** |
| Désinscrit | A utilisé le lien de désinscription, ou plainte pour spam | **Non** |
| Injoignable | Rebond définitif (adresse inexistante) | **Non** |

**Un contact qui se désinscrit ne reçoit plus rien, y compris d'une Séquence en cours** (elle s'arrête). **Aucun double envoi** : une Campagne ne part qu'une fois vers un contact. Les doublons d'e-mail n'existent pas (unique par workspace).

**Après désinscription :** seul le contact peut revenir (lien « Se réabonner », ou nouveau consentement explicite **postérieur** donné dans un autre formulaire, par exemple une case cochée dans le quiz). Une case laissée décochée ne réabonne jamais. **Ni l'admin ni l'éditeur ne peuvent remettre un Désinscrit à « consentement valide »** : décision de conformité, un coach ne passe pas outre un refus.

**Sources de consentement existantes :** le quiz écrit la date et la source du consentement (la version du texte est conservée dans l'Activité). Le **texte par défaut du quiz ne promet pas d'e-mail** (Journal du 28/11/2026) : **avant le premier envoi à des répondants du quiz**, il doit être revu (promesse claire de messages marketing par e-mail, désinscription possible, identité de l'Expéditeur) et republié sous une nouvelle version. Les contacts déjà capturés avec l'ancien texte restent « consentement valide » **seulement si l'utilisateur le confirme** (§9 point 1).

**Base importée (~5 000 contacts de Medo) : consentement inconnu par défaut, donc aucun envoi.** Pour la rendre utilisable, l'**admin** peut enregistrer en masse un **consentement attesté** sur un Segment ou une sélection : texte d'attestation affiché (« J'atteste que ces personnes ont donné leur accord pour recevoir mes e-mails marketing, accord que je peux prouver »), source « Import attesté », date, auteur, une Activité par contact. L'attestation engage la responsable du traitement ; elle ne remplace pas la preuve (export de l'ancien outil à conserver). Une relance de re-confirmation vers les consentements inconnus est **un message marketing lui-même** : hors périmètre (§6).

### 4.2 Désinscription

| Règle | Comportement |
|---|---|
| Lien | Chaque message marketing porte, **non supprimable**, un lien de désinscription dans son pied de page **et** les en-têtes `List-Unsubscribe` / `List-Unsubscribe-Post` (désinscription en un clic depuis la messagerie) |
| Page publique | Sans connexion, **sans saisie** : le lien (signé, propre à un contact et à un workspace, non devinable, sans durée de validité courte) désinscrit directement et affiche « Vous êtes désinscrit(e) », avec « Se réabonner ». Aucune donnée d'un autre contact affichée ; l'adresse est partiellement masquée |
| Effets | Contact Désinscrit ; Activité « Désinscription » (date, message d'origine) ; Séquences en cours arrêtées ; envois non encore partis annulés ; statistique de la Campagne d'origine incrémentée |
| Plainte pour spam | Traitée comme une désinscription, automatiquement (événement du webhook) |
| Rebond définitif | Contact Injoignable, Activité tracée ; rebonds temporaires non comptés |
| Idempotence | Se désinscrire deux fois ne crée ni erreur ni seconde Activité |
| Sécurité | Réponse identique pour un lien inconnu ou invalide (aucune information), limitation de débit, aucune donnée personnelle dans l'adresse |

### 4.3 Pied de page légal (automatique, non modifiable)

Dans tous les messages marketing : raison sociale et adresse postale de l'Expéditeur, **raison de la réception** (« Vous recevez cet e-mail car vous avez accepté de recevoir nos messages ; <source> »), lien de désinscription. Le contenu rédigé par l'utilisateur ne peut ni le retirer ni le masquer.

### 4.4 Écrans

- **Fiche contact** : bloc Consentement (état, date, source, version du texte quand elle existe, historique des changements) ; Activités « Consentement enregistré », « Désinscription », « E-mail envoyé », « Adresse injoignable ».
- **Liste et Segments** : filtre « Consentement » (valide, inconnu, désinscrit, injoignable), combinable et enregistrable ; action groupée admin « Enregistrer un consentement attesté ».
- **Emails > Vue d'ensemble** : panneau « Consentement et désinscription » avec la répartition réelle (direction : maquette).

### 4.5 Critères d'acceptation (3.5)

- [ ] Un contact au consentement inconnu, désinscrit ou injoignable n'est destinataire d'aucune Campagne ni Séquence, même s'il figure dans le Segment choisi (testé pour chaque état)
- [ ] Le lien de désinscription d'un message désinscrit son contact **sans connexion**, une Activité est écrite, une seconde utilisation est sans effet ; un lien falsifié ne révèle rien et ne désinscrit personne
- [ ] Le lien d'un workspace ne peut jamais désinscrire un contact d'un autre workspace
- [ ] Les en-têtes `List-Unsubscribe` et `List-Unsubscribe-Post` sont présents dans les messages marketing
- [ ] Le pied de page légal est présent dans tous les messages, y compris l'e-mail de test, et n'est pas supprimable
- [ ] Une plainte pour spam désinscrit ; un rebond définitif rend injoignable ; les deux sont tracés sur la fiche
- [ ] Un Désinscrit ne peut être remis « valide » ni par l'admin ni par un import ; un nouveau consentement explicite du contact (case cochée postérieure) ou son « Se réabonner » le peut ; une case décochée ne change rien
- [ ] Le consentement attesté en masse est réservé à l'admin, affiche le texte d'attestation, écrit une Activité par contact et est refusé à l'éditeur et à la lecture seule
- [ ] Le filtre « Consentement » fonctionne dans la Liste et les Segments ; les effectifs du panneau de la vue d'ensemble sont cohérents avec la Liste
- [ ] Isolation : un membre du workspace A ne voit ni ne modifie le consentement d'un contact de B

---

## 5. Épics 3.2 et 3.3 — Campagnes et Modèles

### 5.1 Campagne : règles

| Règle | Comportement |
|---|---|
| Cycle de vie | **Brouillon → En cours d'envoi → Envoyée** (ou **Envoyée avec échecs**, **Annulée**). « Programmée » s'ajoute au lot 1 bis (coupable, §7) |
| Destinataires | Un **ciblage** au choix parmi quatre (§5.1 bis). L'éligibilité (§4.1) s'applique **en plus**, identique pour un contact seul comme pour un groupe : le ciblage ne contourne jamais le consentement |
| Décompte avant envoi | Nombre de destinataires et d'exclus **par motif** ; si zéro destinataire, envoi impossible |
| Figement | « Envoyer » fige le **contenu** et la **liste des destinataires** : modifier le Segment ensuite ne change pas cet envoi. Une Campagne envoyée n'est plus modifiable (on la **duplique**) |
| Annulation | Tant que des messages sont en attente, l'admin peut annuler le reste ; ceux déjà partis ne se rappellent pas |
| Échecs | Liste des échecs avec motif en français ; « Renvoyer les échecs » (les destinataires déjà servis ne reçoivent rien de plus) |
| Activité | Un message envoyé = une Activité `email_sent` sur la fiche (objet de la Campagne), écrite par lots ; l'ouverture n'en génère pas |
| Rôles | Admin : envoyer, annuler, supprimer ; éditeur : brouillon, aperçu, test, dupliquer ; lecture seule : consulter |
| Suppression | Une Campagne envoyée se supprime sans effacer les Activités des contacts ; les statistiques disparaissent avec elle (impact annoncé par confirmation) |

### 5.1 bis Ciblage : à qui écrire une newsletter

« Groupe » se traduit en vocabulaire officiel : **Segment**, **Étiquette(s)**, sélection de contacts, ou tous les contacts éligibles. Une Campagne a **un seul mode de ciblage** à la fois :

| Mode | Comportement |
|---|---|
| (a) **Segment enregistré** | Le Segment est réévalué au moment de l'envoi, puis figé |
| (b) **Une ou plusieurs Étiquettes** | Contacts portant **l'une au moins** des Étiquettes choisies (« ou »). Les combinaisons « et » ou les exclusions passent par un Segment |
| (c) **Sélection de contacts** | Depuis la Liste : action groupée **« Envoyer une campagne »** sur les contacts cochés **ou sur tous les résultats du filtre** (même principe que les actions groupées de l'épic 1.4). Crée un brouillon dont la liste de contacts est **fixe** (instantané pris à ce moment : on peut en retirer ou en ajouter, elle ne bouge pas si les filtres ou les contacts changent). Une sélection de 1 contact est le cas d'un envoi à une seule personne |
| (d) **Tous les contacts éligibles** | Toute la base, restreinte par l'éligibilité (§4.1) |

- **Un seul contact** : jamais par les boutons « Écrire / Appeler » de la fiche (retirés à la demande de l'utilisateur). Chemin unique : sélection de 1 dans la Liste. La **fiche contact** peut proposer, dans « Plus d'actions », **« Ajouter à une campagne »** (choix d'un **brouillon** existant ou d'un nouveau brouillon) : **ce n'est pas un envoi**, il faut ensuite ouvrir la Campagne et l'envoyer (recommandé, coupable du lot 1).
- **Récapitulatif obligatoire avant envoi**, quel que soit le mode : « N destinataires, M exclus » avec le **motif** de chaque exclusion (consentement inconnu, désinscrit, injoignable) et la liste consultable des exclus. Pour un contact seul non éligible : « Ce contact ne peut pas recevoir de messages marketing : consentement inconnu », envoi impossible, sans contournement.
- **Newsletter récurrente** : pas de planificateur ni de récurrence automatique au MVP ; une édition se crée par **« Dupliquer »** une Campagne envoyée (contenu repris, ciblage repris pour (a), (b), (d), à revalider pour (c)), que l'on met à jour et envoie. Récurrence automatique : plus tard.

### 5.2 Éditeur et personnalisation

- **Blocs simples** (recommandé, §9) : titre, texte (gras, italique, lien, liste), bouton (libellé + lien `http(s)`), séparateur, image **uniquement le logo du Profil de marque** au MVP. **Ni HTML libre, ni Markdown** : la délivrabilité, la sécurité de l'aperçu et le rendu des messageries ne sont pas maîtrisables sinon. Les images importées arrivent plus tard (stockage à décider).
- **Mise en page de marque unique** (le « minimum de 3.3 ») : couleur, logo et nom du **Profil de marque** de Phase 2, largeur et typographie sûres pour les messageries, lisible en mode sombre. L'utilisateur n'en choisit pas d'autre au lot 1.
- **Variables de personnalisation** : **prénom** (insérée par un bouton, pas tapée), avec **valeur de remplacement** quand le prénom est vide (« Bonjour, » ou « Bonjour <valeur>, »). Aucun message ne part avec une variable non résolue visible. Autres variables (nom, Étiquette…) : plus tard.
- **Objet** (200 caractères au plus, la variable prénom y est permise) et **texte d'aperçu**.
- **Liens** : tout lien est en `http(s)` ; contenu saisi par l'utilisateur affiché sans HTML exécutable (aperçu compris).
- **Aperçu** ordinateur et mobile (cadre de téléphone comme l'aperçu du quiz), avec un contact réel ou fictif au choix.
- **E-mail de test** : envoyé à l'adresse de l'utilisateur connecté (ou à une adresse libre saisie : non, uniquement la sienne, pour éviter un envoi à des tiers hors consentement), objet préfixé « [TEST] », pied de page légal inclus, **aucune Activité, aucun effet sur les statistiques**, compté dans le plafond. Mode simulé : affiché à l'écran.
- **Modèles (lot 2, 3.3 complet)** : « Enregistrer comme Modèle » depuis une Campagne ; « Utiliser un Modèle » à la création ; liste avec effectif d'utilisation (direction : maquette, sans la catégorie « Transactionnel » : hors périmètre). Au lot 1, « **Dupliquer une Campagne** » tient lieu de réutilisation.

### 5.3 Écrans

Emails > **Campagnes** (liste réelle, statuts, destinataires, statistiques quand elles existent), **Éditeur** (blocs à gauche, aperçu à droite, étapes : Contenu, Destinataires, Envoi), **Page d'une Campagne** (avancement, échecs, exclus, statistiques). États : vide, chargement, erreur. Mobile : l'envoi se **lit** sur téléphone, la rédaction est pensée pour ordinateur (écart assumé).

### 5.4 Cas limites

- Segment vide ou sans destinataire éligible : message explicite avec le détail des exclus, pas d'envoi.
- Prénom vide pour une partie des destinataires : valeur de remplacement, jamais « Bonjour , ».
- Le Segment utilise une Étiquette supprimée ou un canal inconnu : critère ignoré **et signalé** (comportement des Segments existants), l'admin doit confirmer avec le décompte réel.
- Un destinataire se désinscrit pendant un envoi en cours : ses messages restants sont annulés (l'éligibilité est revérifiée par lot).
- Fermeture de l'onglet ou redémarrage pendant l'envoi : l'envoi **continue** (file côté serveur) et reprend sans doublon.
- Deux admins lancent la même Campagne : le second lancement est refusé.
- Objet vide, aucun bloc, lien invalide : « Envoyer » désactivé avec la liste des problèmes (comme les contrôles avant publication du quiz).
- Taille du message : alerte au-delà d'un seuil de poids (coupure de Gmail), sans bloquer.

### 5.5 Critères d'acceptation (3.2 et 3.3 minimal)

- [ ] Un éditeur rédige une Campagne par blocs, voit l'aperçu ordinateur et mobile, s'envoie un test (pied de page légal inclus, sans Activité) ; il ne peut pas lancer d'envoi réel
- [ ] Les quatre ciblages fonctionnent (Segment, Étiquettes « l'une au moins », sélection de la Liste cochée ou « tous les résultats du filtre », tous les éligibles) ; une sélection de 1 contact éligible est envoyée, un contact seul non éligible est refusé avec son motif
- [ ] L'action groupée « Envoyer une campagne » crée un brouillon à liste fixe ; « Ajouter à une campagne » depuis la fiche n'envoie rien ; aucun bouton d'envoi direct sur la fiche
- [ ] Dupliquer une Campagne envoyée crée un brouillon avec le même contenu, sans reprendre ses destinataires figés
- [ ] L'admin choisit un ciblage, voit le décompte des destinataires et des exclus par motif, confirme, et la Campagne passe en cours puis Envoyée
- [ ] Le décompte de la confirmation égale le nombre de messages réellement créés, et aucun exclu ne reçoit de message
- [ ] Chaque message envoyé crée une Activité `email_sent` sur la fiche du contact ; une Campagne simulée marque ses messages « simulé » et crée la même Activité
- [ ] Modifier le Segment ou le contenu après « Envoyer » ne change pas l'envoi en cours ; une Campagne envoyée n'est plus modifiable mais se duplique
- [ ] Annuler arrête les messages en attente ; renvoyer les échecs ne sert pas deux fois un même destinataire
- [ ] La variable prénom est remplacée, la valeur de remplacement est utilisée quand le prénom est vide, aucune variable brute n'apparaît dans un message
- [ ] Un lien non `http(s)` ou un texte contenant du HTML n'est jamais rendu comme tel ; la Campagne n'expose rien d'un autre workspace
- [ ] Interdiction respectée : aucun envoi depuis les boutons de la fiche contact
- [ ] Toute l'interface et le contenu de tous les messages système sont en français
- [ ] (Lot 2) Un Modèle enregistré depuis une Campagne se réutilise pour en créer une nouvelle ; la liste des Modèles compte leurs utilisations

---

## 6. Épic 3.4 — Statistiques d'engagement

### 6.1 Ce qui est mesuré (décision proposée, §9 point 3)

| Mesure | Définition | Au MVP |
|---|---|---|
| Envoyés | Messages remis à Resend (hors simulés dans les totaux de production) | Oui |
| Délivrés | Confirmés par le webhook | Oui |
| Rebonds | Rebonds définitifs | Oui |
| Désinscriptions et plaintes | Depuis le lien ou la plainte | Oui |
| **Clics** | Destinataires **uniques** ayant cliqué au moins un lien ; clics totaux affichés à part | **Oui** (webhook `clicked`) |
| **Ouvertures** | Destinataires uniques ayant ouvert | **Non par défaut** : réglage workspace « Mesurer les ouvertures », **désactivé** |

**Pourquoi pas les ouvertures par défaut :** elles passent par un pixel invisible chargé à la lecture, donc une donnée personnelle collectée sans geste actif ; la position de la CNIL sur ces traceurs est **à vérifier avant d'activer** ; et elles sont faussées par les protections des messageries (Apple Mail déclenche des ouvertures automatiques), donc peu fiables. Quand le réglage est activé, la valeur est marquée « indicatif » et le texte de consentement du quiz doit en tenir compte. Le **clic** est le signal retenu (intention réelle), sa mesure doit aussi figurer dans l'information donnée au destinataire (pied de page).

Taux : calculés sur les **délivrés**, « — » quand le dénominateur est nul. Les clics comptent aussi des **scanners de liens** de messageries professionnelles : affichés comme indicatifs, avec une infobulle. Dates et regroupements à l'heure de Paris. Une Activité `email_clicked` par contact et par Campagne (première fois seulement) ; ni ouvertures ni clics répétés n'inondent le fil.

### 6.2 Écrans

Emails > **Vue d'ensemble** réelle (bandeau d'indicateurs sur la période, graphique des 12 semaines, consentement, Séquences actives : direction de la maquette, **sans** les chiffres fictifs ni les ouvertures tant qu'elles sont désactivées) et **détail d'une Campagne** (entonnoir envoyés → délivrés → clics, liens les plus cliqués, désinscriptions, rebonds). Le sélecteur de période du tableau de bord est réutilisé.

### 6.3 Critères d'acceptation (3.4)

- [ ] Les compteurs d'une Campagne correspondent aux événements reçus (testés avec les adresses de test Resend : livré, rebond, plainte) et un événement rejoué n'est pas compté deux fois
- [ ] Les clics sont comptés par destinataire unique ; le détail liste les liens ; l'Activité `email_clicked` n'est écrite qu'une fois par contact et par Campagne
- [ ] Les ouvertures n'apparaissent nulle part tant que le réglage est désactivé ; activé, elles sont marquées « indicatif »
- [ ] Un taux à dénominateur nul affiche « — » ; les totaux de la vue d'ensemble égalent la somme des Campagnes de la période
- [ ] Isolation : aucune statistique d'un autre workspace

---

## 7. Épic 3.1 — Séquences automatisées

### 7.1 Règles

| Règle | Comportement |
|---|---|
| Déclencheurs du MVP | **L'Étiquette « X » est ajoutée** à un contact (couvre les profils du quiz, qui posent une Étiquette) ; **un quiz précis est terminé** (même sans nouvelle Étiquette). Reportés : **l'Étape change** (PRD §6), nouveau contact, inactivité de 90 jours, événements de rendez-vous et de webinaire |
| Entrée | Seulement par un événement **postérieur à l'activation** : les contacts déjà étiquetés ne sont **pas** inscrits (option d'inscription rétroactive : plus tard). Un contact entre **une seule fois** par Séquence (pas de réinscription au MVP) |
| Étapes | Une suite d'**e-mails** séparés par des **délais** (« Attendre 2 jours », heure d'envoi fixe en heure de Paris). Premier e-mail immédiat ou après un délai |
| Éligibilité | §4.1 vérifiée **à chaque e-mail**, pas seulement à l'entrée. Un contact qui n'est plus éligible **sort** de la Séquence (motif tracé) |
| Sorties | Désinscription, rebond définitif, suppression du contact, fin de la suite. Sortie sur événement (« a pris rendez-vous ») : plus tard |
| Modifier une Séquence active | Les e-mails **non encore envoyés** prennent la nouvelle version ; l'historique reste lisible ; supprimer un e-mail déjà programmé pour des inscrits ne l'envoie pas |
| Pause | Une Séquence en pause n'inscrit plus et n'envoie plus ; les inscrits reprennent à la réactivation sans rattrapage de masse (un message en retard de plus de 7 jours est abandonné et tracé) |
| Conditions et actions (« si le lien est cliqué, ajouter l'Étiquette Chaud ») | **Plus tard** (présentes dans la maquette, hors MVP) |
| Activité | Chaque message = `email_sent` (avec la Séquence et l'étape) ; l'entrée dans la Séquence et la sortie sont tracées |
| Plafond | Les envois de Séquences partagent le plafond du workspace avec les Campagnes (§3.1) |
| Rôles | Admin : activer, mettre en pause, supprimer ; éditeur : rédiger ; lecture seule : consulter |

### 7.2 Écrans

Emails > **Séquences** (liste : déclencheur, nombre d'étapes, inscrits, clics, statut) et **parcours d'une Séquence** (déclencheur, e-mails, attentes : direction de `sequence-flow.tsx`, sans les nœuds « Action » au MVP), avec les statistiques par e-mail. Le même éditeur de blocs que les Campagnes.

### 7.3 Cas limites

Un contact déclenche deux fois l'événement (Étiquette retirée puis remise) : une seule inscription. Étiquette ajoutée par une action groupée sur 400 contacts : 400 inscriptions étalées par la file et le plafond. Séquence dont le premier e-mail est immédiat mais le contact n'a pas de consentement valide : **inscrit puis sorti** avec le motif « consentement » (traçable), aucun message. Étiquette du déclencheur supprimée : la Séquence est mise en pause et signalée.

### 7.4 Critères d'acceptation (3.1)

- [ ] Un quiz terminé avec consentement coché inscrit la répondante à la Séquence liée à son Étiquette de profil et lui envoie le premier e-mail ; sans consentement elle est écartée, aucun message
- [ ] Un contact n'entre qu'une fois ; les contacts étiquetés avant l'activation ne sont pas inscrits
- [ ] Les délais sont respectés (testé avec une horloge simulée) et l'éligibilité est revérifiée à chaque e-mail ; une désinscription au jour 3 stoppe les e-mails suivants
- [ ] Mettre en pause arrête tout envoi ; réactiver reprend sans rafale
- [ ] Modifier un e-mail non envoyé change son contenu pour les inscrits ; un e-mail déjà envoyé reste tel quel dans l'historique
- [ ] Les statistiques par e-mail sont cohérentes avec celles des Campagnes (mêmes définitions)
- [ ] Isolation : une Séquence ne s'applique qu'aux contacts de son workspace ; l'événement d'un workspace n'inscrit personne dans un autre

---

## 8. Ordre d'exécution, dépendances, plus petit lot utile

**Écart assumé au développement phase-verrouillé** : la Phase 3 démarre alors que la Phase 2 n'est pas close (2.2 et 2.4 mis de côté, 2.1 en attente de la recette de Medo, 2.5 lot 2 à décider, 2.3 Challenge dépend de l'envoi d'e-mails). Décision de l'utilisateur du 01/12/2026, consignée au Journal. Un défaut de la Phase 2 révélé par la recette passe avant la suite.

**Épic 3.6 ajouté à la feuille de route** : sur le modèle de l'épic 1.6 (fondations en premier), la file d'envoi, l'Expéditeur et les webhooks n'appartiennent à aucun des cinq épics de la feuille de route mais conditionnent tous les autres. `docs/ROADMAP.md` n'est pas modifié ici (à ajouter sur décision de l'utilisateur).

| # | Épic | Taille | Dépend de | Lot |
|---|---|---|---|---|
| 1 | **3.6 Fondations d'envoi** | M | ADR et spec de l'`architect` ; domaine et clés (`devops`) | 1 |
| 2 | **3.5 Conformité RGPD** | M | 3.6 (webhooks de rebond et de plainte, expédition du pied de page) | 1 |
| 3 | **3.2 Campagnes** (avec 3.3 minimal : mise en page de marque + dupliquer) | L | 3.6, 3.5 (éligibilité), Segments et Profil de marque (livrés) | 1 |
| 4 | **3.4 Statistiques d'engagement** | S/M | 3.2, événement clic du webhook | 2 |
| 5 | **3.3 Modèles réutilisables** (bibliothèque) | S | 3.2 | 2 |
| 6 | **3.1 Séquences automatisées** | L | 3.2 (éditeur et file), 3.5, 3.4 (statistiques par e-mail) | 3 |
| 7 | Reportés | | | 4 |

**Pourquoi cet ordre :** on ne peut pas envoyer légalement sans l'éligibilité et la désinscription (3.5), ni sans file ni expéditeur (3.6) ; une campagne vers un Segment (3.2) est le plus petit geste qui sert déjà Medo (la newsletter à sa base consentante) ; les Séquences sont l'épic le plus lourd (états, horloge, reprise) et réutilisent tout ce qui précède, donc elles viennent en dernier. L'ordre « 3.5 → 3.2 → 3.3 → 3.4 → 3.1 » proposé est retenu, avec 3.6 en tête et 3.3 après les statistiques.

**Lot 1 — le plus petit lot utile.** *Medo envoie une première newsletter à un Segment de contacts consentants, avec désinscription fonctionnelle, sans jamais écrire à quelqu'un qui ne le peut pas.* Contient : Expéditeur, modes simulé / réel, file et reprise, webhooks (délivré, rebond, plainte), éligibilité et désinscription, pied de page légal, consentement attesté de la base importée, éditeur par blocs, aperçu, test, décompte et envoi, suivi d'envoi, Activité `email_sent`, dupliquer. **Ne contient pas** : clics et statistiques, Modèles enregistrés, programmation, Séquences. *(Coupables sans regret dans le lot 1 si la vitesse prime : « Programmer l'envoi », « Annuler », variables de remplacement avancées.)*

**Lot 2 :** clics et statistiques (3.4), Modèles (3.3). **Lot 3 :** Séquences (3.1) à deux déclencheurs. **Plus tard :** Étape changée, nouveau contact, inactivité, conditions et actions, inscription rétroactive, images importées, HTML libre, tests A/B, ouvertures par défaut, domaine d'envoi par workspace (revente), double opt-in.

---

## 9. Points à faire valider par l'utilisateur

1. **Consentement de la base existante.** Le serveur refuse tout envoi sans consentement valide ; les ~5 000 contacts importés sont « inconnus ». Recommandation : **attestation en masse par l'admin** (§4.1), sur les contacts dont Medo détient la preuve (export de l'ancien outil). Idem pour les répondantes du quiz capturées avant la revue du texte de consentement : valides **seulement si** l'utilisateur le confirme. Alternative : n'envoyer qu'aux nouvelles captures après revue du texte (plus sûr, plus lent).
2. **Aucun double opt-in au MVP.** La case explicite, distincte, non cochée du quiz suffit juridiquement ; le rebond et la plainte protègent la délivrabilité. Le double opt-in (e-mail de confirmation) est reporté.
3. **Mesure : clics oui, ouvertures non par défaut** (§6.1), le réglage existant mais désactivé. Écart avec la maquette qui montre un taux d'ouverture. À confirmer, ainsi que la vérification de la doctrine CNIL sur les traceurs avant d'activer.
4. **Éditeur par blocs seulement** (ni HTML libre, ni Markdown), image limitée au logo du Profil de marque, un seul Modèle de mise en page au lot 1.
5. **Qui envoie et plafond :** seul l'**admin** lance un envoi réel (l'éditeur rédige et teste) ; plafond de **500 messages par jour** au départ avec étalement automatique (montée en charge du domaine neuf), à relever après les premières campagnes et selon le plan Resend choisi (coût à confirmer par l'utilisateur).

*À utiliser avec `docs/phases/phase-3-spec-technique.md` (à produire par l'agent `architect`) pour l'implémentation.*
