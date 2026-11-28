# PRD — Phase 2 : Lead Magnet Manager

**Statut :** rédigé le 28/11/2026 (démarrage anticipé de la Phase 2, voir `docs/JOURNAL.md` du 28/11/2026). Seul l'épic 2.1 est détaillé.
**Documents liés :** `docs/PRD.md` (§3 contact colonne vertébrale, §4 principe 70/30, §6 contrats, §7 vocabulaire), `docs/ROADMAP.md`, backlog dans `docs/TASKS.md`. Spécification technique à produire par l'agent `architect` : `docs/phases/phase-2-spec-technique.md`.
**Références (non normatives) :** l'aperçu à données fictives `src/app/apercu/lead-magnets/quiz/` (constructeur : Questions, Résultats, Capture, Publication, puis Statistiques) et **Leadora**, SaaS de quiz abouti de l'utilisateur (projet séparé, consulté en lecture seule), dont on reprend la publication versionnée, les contrôles avant publication, le calcul du résultat, l'expérience de la répondante, les statistiques et la gestion des quiz. En cas d'écart, **ce document fait foi** (voir §2.7).

---

## 1. Vision de la Phase 2

Faire entrer de nouveaux contacts qualifiés dans le CRM sans outil tiers : chaque lead magnet est un **type** (quiz, formulaire d'opt-in, puis d'autres), créé avec son propre constructeur, publié par un lien public, et qui écrit dans la même table `contacts` via le même service d'upsert par e-mail que `POST /api/contacts` (PRD §6). Aucun module ne tient sa propre liste de leads.

| Épic | Objectif | Détail |
|---|---|---|
| 2.1 Quiz | Recréer le quiz « Talent Impact » de Medo dans un constructeur, le publier par lien public, et faire arriver chaque répondante dans le CRM avec son profil en Étiquette | **Détaillé ci-dessous** |
| 2.2 Formulaire d'opt-in | Capture rapide (quelques champs, sans profil), même contrat d'écriture et même page publique que le quiz | Plus tard |
| 2.3 Challenge multi-jours | Inscription à une séquence de contenus sur plusieurs jours avant l'offre | Plus tard (dépend de l'envoi d'e-mails, Phase 3) |
| 2.4 Webinaire | Inscription, rappels et suivi de présence, en remplacement partiel de Systeme.io | Plus tard |
| 2.5 Attribution (UTM) | Tableau qui relie chaque contact à son canal d'arrivée, à partir des UTM, du référent et de la réponse « Comment nous avez-vous connu ? » collectés dès 2.1 | Plus tard |

**Objectif MVP de l'utilisateur :** un second module opérationnel (le quiz) branché sur le CRM livré en Phase 1. La Phase 2 démarre avant la validation formelle de la Phase 1 ; un défaut révélé par l'import réel des 5 000 contacts passe avant la suite (Journal du 28/11/2026).

---

## 2. Épic 2.1 — Quiz

### 2.1 Problème

Le quiz « Talent Impact » de Medo vit hors de la plateforme et transmet ses résultats par un webhook n8n : les répondantes arrivent sans profil exploitable, sans trace de leurs réponses, et le taux de complétion n'est pas mesuré. Medo ne peut donc ni segmenter ces contacts par profil ni savoir ce que le quiz rapporte.

### 2.2 Utilisateurs

| Qui | Accès | Ce qu'il fait |
|---|---|---|
| **Coach — admin** | Connecté | Tout ce que fait l'éditeur, plus : dépublier, archiver, restaurer, supprimer un quiz ; modifier le profil de marque du workspace |
| **Coach — éditeur** | Connecté | Créer, dupliquer, modifier et publier (ou republier) un quiz ; consulter ses statistiques et les fiches des répondantes |
| **Lecture seule** | Connecté | Consulter la liste des quiz, leurs statistiques et les fiches |
| **Répondante** | **Public, non connecté** | Ouvrir le lien, répondre, laisser son prénom et son e-mail, lire son résultat. Elle est un **contact**, jamais un utilisateur de la plateforme |

Matrice de rôles alignée sur la Phase 1 (viewer lecture, editor écriture courante, admin suppression et configuration).

### 2.3 Parcours

**A. Préparer le profil de marque (admin, une fois).** Paramètres > Profil de marque : nom affiché, logo, couleur principale. C'est le seul « design » du MVP : ces trois éléments habillent la page publique. Ni thème, ni police, ni domaine, ni marque blanche.

**B. Construire le quiz (admin ou éditeur).** Lead magnets > Nouveau > Quiz. Le quiz naît en **brouillon**. Constructeur en 5 étapes, **enregistrement automatique**, aperçu ordinateur / mobile disponible à chaque étape :
1. **Informations** : titre, texte d'introduction, adresse publique (slug, proposée depuis le titre, modifiable).
2. **Questions** : questions ordonnées (ajout, modification, réordonnancement, suppression) ; pour chaque question, 2 réponses ou plus, **choix unique**, chacune rattachée à **un** profil.
3. **Résultats** : profils (ex. « Bâtisseuse »), avec pour chacun : nom, priorité, titre et texte du résultat (la valeur offerte), **Étiquette** associée (choisie parmi celles du workspace ou créée sur place), appel à l'action (texte du bouton + lien, ex. « Prendre rendez-vous »).
4. **Capture** : texte de l'écran de capture, libellé du consentement marketing, question facultative « Comment nous avez-vous connu ? » (activable, choix modifiables, avec « Autre »).
5. **Publication** : liste des problèmes bloquants (chacun renvoie à son étape), « Publier », lien public copiable, **liens de partage par canal** (Facebook, e-mail, WhatsApp, lien direct…) avec paramètres UTM pré-remplis.

**C. Répondre (répondante, mobile d'abord).** Ouvre le lien → accueil du quiz aux couleurs du workspace → **une question à la fois**, barre de progression, retour possible à la question précédente ; si elle recharge la page dans le même onglet, elle reprend là où elle en était → écran de capture : prénom, e-mail, case de consentement marketing **distincte, facultative, non cochée**, « Comment nous avez-vous connu ? » si activée → « Découvrir mon profil » → page de résultat.

**D. Page de résultat (principe 70/30, PRD §4).** Titre et texte du résultat du profil (la valeur réelle, suffisante seule), puis le bouton d'appel à l'action (la suite : l'accompagnement). Aucune autre donnée.

**E. Retrouver la répondante (coach).** Le contact apparaît dans la Liste avec l'Étiquette du profil et, dans son fil d'activité, une entrée « Quiz complété : Talent Impact — profil Bâtisseuse », dépliable pour lire les questions et les réponses données.

**F. Gérer et mesurer (coach).** Liste des quiz avec statut ; actions dupliquer, dépublier, archiver / restaurer, supprimer ; page Statistiques par quiz.

### 2.4 Règles métier

**Calcul du résultat**

| Règle | Comportement |
|---|---|
| Profil majoritaire | Chaque réponse choisie compte 1 pour son profil ; le profil qui totalise le plus de réponses l'emporte |
| Égalité | Départagée par la **priorité** du profil (la plus haute l'emporte), puis par l'**ordre de définition** (le premier créé l'emporte). Résultat déterministe : mêmes réponses, même profil |
| Toutes les questions sont obligatoires | Impossible d'atteindre la capture sans une réponse à chaque question |
| Calcul côté serveur, toujours | Le navigateur n'envoie que les **identifiants des réponses** choisies ; le serveur recalcule le profil à partir de la version publiée concernée. Aucun score ni profil envoyé par le navigateur n'est accepté |

**Publication versionnée et cycle de vie**

| Règle | Comportement |
|---|---|
| Publier fige une version | Le lien public sert la dernière version publiée, jamais le brouillon en cours |
| Modifications non publiées | Modifier un quiz publié crée des « modifications non publiées » (signalées dans le constructeur et la liste) ; le lien public est inchangé tant qu'on ne republie pas |
| Participation liée à sa version | Chaque participation reste liée à la version publiée **au moment où elle a commencé** : une répondante en cours n'est pas perturbée par une republication ; ses réponses restent lisibles telles qu'elles ont été données (fil d'activité, statistiques par profil). La technique est laissée à l'agent `architect` |
| Dépublier (admin) | Coupe le lien public (page « Ce quiz n'est pas disponible ») ; participations, contacts et statistiques conservés ; republiable |
| Archiver / restaurer (admin) | Archivé : retiré de la liste par défaut, lien coupé, lecture seule ; restaurer le remet en brouillon (lien coupé jusqu'à republication) |
| Dupliquer | Crée un nouveau brouillon (contenu copié, nouvelle adresse, sans participations ni statistiques) |
| Supprimer (admin) | Confirmation annonçant l'impact (nombre de participations et de statistiques perdues) ; les contacts, Étiquettes et Activités issus du quiz sont **conservés** |
| Adresse publique | Slug unique ; un brouillon, un quiz dépublié ou archivé et une adresse inconnue ne révèlent pas le contenu du quiz |

**Contrôles avant publication** (bloquants, chacun rattaché à son étape du constructeur) : titre renseigné ; au moins une question ; au moins 2 réponses par question ; aucune réponse vide ; chaque réponse rattachée à un profil ; au moins 1 profil ; chaque profil a un texte de résultat ; **chaque profil peut être obtenu** par au moins une réponse ; chaque profil a une Étiquette ; lien d'appel à l'action en `http(s)` s'il est renseigné ; libellé du consentement renseigné.

**Soumission (écriture dans le CRM)**

| Règle | Comportement |
|---|---|
| Contrat unique | Contact créé ou retrouvé par le **même service d'upsert par e-mail** que `POST /api/contacts` (PRD §6) ; aucun chemin d'écriture concurrent |
| E-mail | Obligatoire, format validé, normalisé comme en Phase 1 ; prénom facultatif |
| Nouveau contact | Type Prospect, première Étape du workspace, **origine = le quiz** (une Origine par quiz, nommée d'après lui) |
| Contact existant | Rien n'est écrasé (règle de l'upsert Phase 1 : seuls les champs vides sont complétés) ; son origine est conservée, le quiz reste tracé par l'Activité |
| Étiquette | L'Étiquette du profil obtenu est ajoutée (Activité `tag_added` si elle manquait). Celles d'un précédent passage ne sont jamais retirées |
| Activité | Une Activité `quiz_completed` par participation terminée, avec dans `metadata` : quiz, version, profil obtenu, questions et réponses telles qu'affichées, « connu par », UTM, référent |
| Plusieurs passages | Même e-mail, nouveau passage : un seul contact, une nouvelle Activité, compté comme un nouveau quiz terminé |
| Consentement | Distinct de la soumission, facultatif, non coché par défaut. Coché : consentement marketing tracé (date, source = le quiz, **version du texte** affiché). Non coché : le contact est créé et voit son résultat, **sans** consentement marketing. Jamais déduit de l'e-mail seul |
| Origine du trafic | Les paramètres `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content` du lien et le référent sont conservés avec la participation (stockage simple ; le tableau d'attribution est l'épic 2.5) |
| Atomicité | Contact, Étiquette, Activités et participation réussissent ou échouent ensemble |
| Échec | Message générique (« Une erreur est survenue, réessayez »), réponses conservées à l'écran ; aucune donnée interne exposée |

**Statistiques** (par quiz, scopées au workspace)

| Mesure | Définition |
|---|---|
| Visites | Ouvertures de la page publique, **une par session** de navigation |
| Démarrages | Participations ayant répondu à la première question |
| Quiz terminés | Participations soumises avec un e-mail valide |
| Taux de complétion | Quiz terminés / démarrages |
| Répartition par profil | Nombre et part de quiz terminés par profil obtenu |
| Origine du trafic | Visites et quiz terminés par source UTM, à défaut par référent, à défaut « Lien direct » |

Visites et démarrages sont **anonymes** : ni e-mail, ni nom, ni adresse IP en clair, ni identifiant persistant de la personne. Période par défaut : depuis la première publication.

**Page publique — exigences de sécurité** (solution conçue par `architect`, vérifiée par `qa`)
- Aucune donnée d'un autre workspace ni d'un autre quiz : seuls le contenu de la version publiée et le profil de marque sont lisibles ; aucun contact, Étiquette ou statistique exposé
- Le lien ne permet pas de lister les autres quiz ou workspaces
- Limitation de débit **par adresse IP et par quiz** sur la soumission et sur le comptage des visites et démarrages ; protection anti-robot sans friction (pas de captcha visuel au MVP)
- Taille de requête bornée, validation stricte de tous les champs (réponses = identifiants appartenant à la version concernée) ; contenu saisi par le coach affiché sans HTML exécutable
- Mobile d'abord : utilisable d'une main sur un écran de 360 px, sans défilement horizontal

### 2.5 Critères d'acceptation (épic 2.1)

- [ ] Le quiz « Talent Impact » est recréé dans le constructeur (5 étapes, enregistrement automatique, aperçu mobile), publié, et son lien s'ouvre sur un téléphone sans compte
- [ ] Tant qu'un contrôle bloquant échoue, « Publier » est refusé et chaque problème renvoie à son étape
- [ ] Modifier un quiz publié affiche « modifications non publiées » et ne change pas le lien public avant republication
- [ ] Une participation commencée avant une republication se termine sur sa version ; ses réponses restent identiques sur la fiche et dans les statistiques
- [ ] Brouillon, quiz dépublié ou archivé et adresse inconnue ne montrent aucun contenu du quiz ; dépublier conserve participations et contacts
- [ ] Dupliquer crée un brouillon sans participations ; supprimer annonce l'impact et conserve contacts et Activités
- [ ] Une question à la fois, barre de progression ; un rechargement dans le même onglet reprend à la bonne question
- [ ] Le résultat n'apparaît qu'après un e-mail valide ; la case de consentement, distincte et facultative, est décochée à l'ouverture
- [ ] Le profil est recalculé côté serveur à partir des identifiants de réponses ; un score ou un profil forgé par le navigateur est sans effet ; égalité départagée par priorité puis ordre de définition (testé)
- [ ] E-mail inconnu : contact Prospect, première Étape, origine = le quiz, Étiquette du profil, Activités `contact_created`, `tag_added` et `quiz_completed`
- [ ] E-mail existant : aucun doublon, aucun champ renseigné écrasé, origine inchangée, Étiquette ajoutée, nouvelle Activité `quiz_completed`
- [ ] Consentement coché : date, source et version du texte tracées ; non coché : contact créé sans consentement marketing
- [ ] UTM, référent et « Comment nous avez-vous connu ? » se retrouvent dans l'Activité `quiz_completed` ; les liens de partage par canal portent des UTM pré-remplis
- [ ] Sur la fiche, « Quiz complété : <quiz> — profil <X> » se déplie et affiche questions et réponses
- [ ] La page de résultat affiche titre, texte et bouton d'action, aux couleurs du profil de marque
- [ ] Statistiques : visites (une par session), démarrages, terminés, taux de complétion, répartition par profil, origine du trafic, cohérents avec un parcours de test ; rien de personnel stocké pour visites et démarrages
- [ ] Isolation : un membre du workspace A ne peut ni lire, ni modifier, ni voir les statistiques d'un quiz de B ; une soumission sur un quiz de A n'écrit que dans A
- [ ] Une rafale de soumissions (même IP, même quiz) est limitée sans écriture ; une requête trop grosse ou malformée est refusée
- [ ] Viewer : lecture seule ; éditeur : création, duplication, modification, publication ; admin : dépublication, archivage, restauration, suppression, profil de marque
- [ ] Toute l'interface, publique comprise, est en français, avec le vocabulaire officiel (PRD §7)

### 2.6 Hors périmètre (épic 2.1)

- IA (génération de questions ou de résultats)
- Quotas et offres d'abonnement (limites de quiz ou de participations)
- Thèmes graphiques multiples, polices, domaine personnalisé, marque blanche : seul le mini profil de marque existe
- Score par points (mode « plages »), points pondérés, logique conditionnelle entre questions
- Questions à choix multiple ou à texte libre (voir question ouverte 1)
- Images dans les questions et les réponses
- Import d'un quiz existant (le quiz est recréé à la main)
- Intégration dans un site externe (iframe, script) : lien public de la plateforme uniquement
- Envoi du résultat par e-mail et déclenchement d'une séquence (Phase 3)
- Choix du moment de la capture : l'e-mail est toujours demandé avant le résultat
- Tableau d'attribution multi-sources (épic 2.5) ; tests A/B ; modèles de quiz
- Changement automatique d'Étape ou de Type selon le profil

### 2.7 Écarts avec les références

- **Aperçu** (`/apercu/lead-magnets/quiz`) : il montre des éléments non livrés (choix du moment de capture, score calculé, séquence « Résultats du quiz », étiquette générique « Quiz terminé », origine « Quiz en ligne », code `<iframe>`, « points au profil ») et ne montre pas encore : étape Informations, profil de marque, priorité et Étiquette par profil, appel à l'action par profil, « Comment nous avez-vous connu ? », modifications non publiées, liens de partage par canal.
- **Leadora** : étapes « Profils » et « Résultats » fusionnées en une seule (Résultats) ; étape « Design » réduite au profil de marque du workspace (hors constructeur) ; quotas, thèmes, mode « plages », choix multiple et images non repris.

### 2.8 Questions ouvertes

**Tranchées le 28/11/2026 : les cinq recommandations ci-dessous sont retenues** (voir `docs/JOURNAL.md`). Elles font désormais partie des règles de l'épic ; le point 3 reste à confirmer techniquement par l'agent `architect`.

1. **Questions à choix multiple** (recommandé : choix unique seulement au MVP ; le choix multiple complique la règle majoritaire et l'égalité).
2. **Couleur de marque** (recommandé : une des 8 teintes de la palette de la plateforme au MVP, contraste garanti et cohérent avec `code-style.md` ; couleur libre plus tard).
3. **Écriture depuis la page publique** : aucun utilisateur connecté (recommandé : le service d'upsert reçoit, côté serveur, un contexte de workspace déduit du quiz publié, plutôt qu'un appel HTTP à `POST /api/contacts` avec clé d'API ; point ouvert du Journal du 22/10).
4. **Texte du consentement** (recommandé : libellé par défaut qui ne promet pas l'envoi du résultat par e-mail, aucun envoi avant la Phase 3 ; modifiable par quiz, chaque modification crée une nouvelle version du texte).
5. **Étape des nouveaux contacts** (recommandé : première Étape du workspace au MVP, plutôt qu'une Étape choisie par quiz).

---

*À utiliser avec `docs/phases/phase-2-spec-technique.md` (à produire par l'agent `architect`) pour l'implémentation.*
