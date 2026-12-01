# PRD — Phase 2 : Lead Magnet Manager

**Statut :** rédigé le 28/11/2026 (démarrage anticipé de la Phase 2, voir `docs/JOURNAL.md` du 28/11/2026). Seul l'épic 2.1 est détaillé.
**Révisé le 29/11/2026** : refonte de l'épic 2.1 demandée par l'utilisateur (profils avant les questions, points par profil, contenu du résultat, moment de la capture, champs de capture ; Journal du 29/11/2026, `docs/adr/005-quiz-profils-et-capture.md`). Les passages modifiés portent la mention **(révisé le 29/11/2026)** ; l'ancien texte est rappelé quand une règle change.
**Révisé le 30/11/2026** : second mode de calcul « par plage de score », au choix du coach par quiz (demande de l'utilisateur, Journal du 30/11/2026, `docs/adr/006-quiz-mode-plages-de-score.md` ; revient sur l'exclusion du mode « plages » du 29/11/2026). Passages modifiés : mention **(révisé le 30/11/2026)**.
**Révisé le 30/11/2026** (ordre des épics) : l'épic 2.2 est mis de côté, l'épic 2.5 Attribution est détaillé au §3 (Journal du 30/11/2026). Les recommandations du §3 sont **à valider par l'utilisateur** (§3.9).
**Documents liés :** `docs/PRD.md` (§3 contact colonne vertébrale, §4 principe 70/30, §6 contrats, §7 vocabulaire), `docs/ROADMAP.md`, backlog dans `docs/TASKS.md`. Spécification technique à produire par l'agent `architect` : `docs/phases/phase-2-spec-technique.md`.
**Références (non normatives) :** l'aperçu à données fictives `src/app/apercu/lead-magnets/quiz/` (constructeur : Questions, Résultats, Capture, Publication, puis Statistiques) et **Leadora**, SaaS de quiz abouti de l'utilisateur (projet séparé, consulté en lecture seule), dont on reprend la publication versionnée, les contrôles avant publication, le calcul du résultat, l'expérience de la répondante, les statistiques et la gestion des quiz. En cas d'écart, **ce document fait foi** (voir §2.7).

---

## 1. Vision de la Phase 2

Faire entrer de nouveaux contacts qualifiés dans le CRM sans outil tiers : chaque lead magnet est un **type** (quiz, formulaire d'opt-in, puis d'autres), créé avec son propre constructeur, publié par un lien public, et qui écrit dans la même table `contacts` via le même service d'upsert par e-mail que `POST /api/contacts` (PRD §6). Aucun module ne tient sa propre liste de leads.

| Épic | Objectif | Détail |
|---|---|---|
| 2.1 Quiz | Recréer le quiz « Talent Impact » de Medo dans un constructeur, le publier par lien public, et faire arriver chaque répondante dans le CRM avec son profil en Étiquette | **Détaillé ci-dessous** |
| 2.5 Attribution (UTM) | Tableau qui relie chaque contact à son canal d'arrivée, à partir des UTM, du référent et de la réponse « Comment nous avez-vous connu ? » collectés dès 2.1 | **Détaillé au §3** (prochain épic, décision du 30/11/2026) |
| 2.4 Webinaire | Inscription, rappels et suivi de présence, en remplacement partiel de Systeme.io | **Mis de côté le 01/12/2026** (reporté, non annulé) |
| 2.3 Challenge multi-jours | Inscription à une séquence de contenus sur plusieurs jours avant l'offre | Plus tard (dépend de l'envoi d'e-mails, Phase 3) |
| 2.2 Formulaire d'opt-in | Capture rapide (quelques champs, sans profil), même contrat d'écriture et même page publique que le quiz | **Mis de côté le 30/11/2026** (reporté, non annulé : à reprendre plus tard) |

**Ordre d'exécution (révisé le 30/11/2026, Journal) :** 2.1 (livré, recette Medo en attente) → **2.5** → 2.4 → 2.3, avec **2.2 en attente**. L'ancien ordre était 2.1 → 2.2 → 2.5 → 2.4 → 2.3.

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
| **Répondante** | **Public, non connecté** | Ouvrir le lien, répondre, lire son résultat et laisser ses coordonnées (avant ou après le résultat selon le quiz ; facultatif si le coach l'a choisi, révisé le 29/11/2026). Elle est un **contact** dès qu'elle laisse son e-mail, jamais un utilisateur de la plateforme |

Matrice de rôles alignée sur la Phase 1 (viewer lecture, editor écriture courante, admin suppression et configuration).

### 2.3 Parcours

**A. Préparer le profil de marque (admin, une fois).** Paramètres > Profil de marque : nom affiché, logo, couleur principale. C'est le seul « design » du MVP : ces trois éléments habillent la page publique. Ni thème, ni police, ni domaine, ni marque blanche.

**B. Construire le quiz (admin ou éditeur).** Lead magnets > Nouveau > Quiz. Le quiz naît en **brouillon**. Constructeur en **6 étapes** (révisé le 29/11/2026 : 5 étapes à l'origine, les profils étaient définis à l'étape Résultats, après les questions), **enregistrement automatique**, aperçu ordinateur / mobile disponible à chaque étape (l'aperçu mobile est présenté dans un cadre de téléphone) :
1. **Informations** : titre, texte d'introduction, adresse publique (slug, proposée depuis le titre, modifiable).
2. **Profils** (nouveau) : le **mode de calcul** du quiz (révisé le 30/11/2026) : « Points par profil » (par défaut) ou « Par plage de score » ; les résultats possibles (ex. « Bâtisseuse »), avec pour chacun un nom et une priorité ; en mode points par profil, affichage du **potentiel** de chaque profil (points qu'il peut atteindre au maximum) pour juger l'équilibre du quiz.
3. **Questions** : questions ordonnées (ajout, modification, réordonnancement, suppression) ; pour chaque question, 2 réponses ou plus, **choix unique** ; chaque réponse **donne de 0 à 10 points à un ou plusieurs profils** (révisé : à l'origine, une réponse était rattachée à un seul profil) ; potentiel par profil rappelé. **En mode « par plage de score »** (révisé le 30/11/2026) : chaque réponse donne de 0 à 10 points au **score global** du quiz (un seul champ par réponse) ; le score possible (de X à Y) est rappelé.
4. **Résultats** : en mode « par plage de score » (révisé le 30/11/2026), d'abord les **plages de score** : une plage (de, à) par profil sur une barre du score possible, bouton « Répartir automatiquement », trous et chevauchements signalés, case « Afficher le score à la répondante ». Puis, pour chaque profil, la page de résultat : titre et texte du résultat (la valeur offerte), listes facultatives **forces**, **axes de progrès**, **recommandations** (5 éléments au plus chacune, nouveau), **Étiquette** associée (choisie parmi celles du workspace ou créée sur place), appel à l'action (texte du bouton + lien, ex. « Prendre rendez-vous »).
5. **Capture** : **moment de la capture** (nouveau) : « avant le résultat » (par défaut, comportement d'origine) ou « après le résultat », formulaire obligatoire ou facultatif ; champs : e-mail (toujours demandé), prénom, nom et téléphone (chacun masqué, facultatif ou obligatoire), jusqu'à **5 champs complémentaires** (texte court ou liste de choix, obligatoires ou non) ; texte de l'écran de capture, libellé du consentement marketing, question facultative « Comment nous avez-vous connu ? » (activable, choix modifiables, avec « Autre »).
6. **Publication** : liste des problèmes bloquants (chacun renvoie à son étape), « Publier », lien public copiable, **liens de partage par canal** (Facebook, e-mail, WhatsApp, lien direct…) avec paramètres UTM pré-remplis.

**C. Répondre (répondante, mobile d'abord).** Ouvre le lien → accueil du quiz aux couleurs du workspace → **une question à la fois**, barre de progression, retour possible à la question précédente ; si elle recharge la page dans le même onglet, elle reprend là où elle en était. Puis, selon le moment de capture choisi (révisé le 29/11/2026) :
- **Avant le résultat** (par défaut) : écran de capture (e-mail, champs demandés, case de consentement marketing **distincte, facultative, non cochée**, champs complémentaires, « Comment nous avez-vous connu ? » si activée) → « Découvrir mon profil » → page de résultat complète.
- **Après le résultat, facultatif** : page de résultat complète, puis le formulaire en dessous, avec « Non merci » ; elle peut partir sans rien laisser.
- **Après le résultat, obligatoire** : titre et texte du résultat affichés tout de suite ; forces, axes de progrès, recommandations et appel à l'action apparaissent après l'envoi du formulaire *(sens d'« obligatoire » proposé par l'agent `architect`, à confirmer)*.

**D. Page de résultat (principe 70/30, PRD §4).** Titre et texte du résultat du profil (la valeur réelle, suffisante seule), puis, s'ils sont remplis, forces, axes de progrès et recommandations, puis le bouton d'appel à l'action (la suite : l'accompagnement). Aucune autre donnée : jamais les points par réponse ni par profil ; le **score total** (« Votre score : 24 / 40 ») n'apparaît que si le coach l'a choisi en mode « par plage de score » (révisé le 30/11/2026), avec le titre et le texte, même quand la capture obligatoire verrouille le reste. (Révisé le 29/11/2026 : listes ajoutées.)

**E. Retrouver la répondante (coach).** Le contact apparaît dans la Liste avec l'Étiquette du profil et, dans son fil d'activité, une entrée « Quiz complété : Talent Impact — profil Bâtisseuse », dépliable pour lire les questions et les réponses données, les points par profil et les champs complémentaires (révisé le 29/11/2026). Une répondante qui n'a laissé aucune coordonnée n'apparaît pas dans le CRM ; elle est comptée dans les statistiques.

**F. Gérer et mesurer (coach).** Liste des quiz avec statut ; actions dupliquer, dépublier, archiver / restaurer, supprimer ; page Statistiques par quiz.

### 2.4 Règles métier

**Calcul du résultat**

| Règle | Comportement |
|---|---|
| Mode de calcul (nouveau, 30/11/2026) | Choisi **par quiz** : « Points par profil » (par défaut) ou « Par plage de score ». Un quiz existant, sans choix enregistré, est en mode points par profil et donne le même résultat qu'avant. Changer de mode **ne supprime rien** : les points par profil, les points au score global et les plages restent enregistrés ; seul le jeu du mode actif sert au calcul, à l'aperçu et aux contrôles |
| Points par profil (révisé le 29/11/2026) | Chaque réponse donne de 0 à 10 points (entiers) à un ou plusieurs profils ; le profil qui totalise le plus de points l'emporte. Pas de coefficient de question. *À l'origine : chaque réponse comptait 1 pour son unique profil (profil majoritaire) ; les quiz déjà publiés donnent le même résultat qu'avant (1 point par réponse)* |
| Par plage de score (nouveau, 30/11/2026) | Chaque réponse donne de 0 à 10 points (entiers, jamais négatifs) au score global ; le score de la répondante est la somme de ses réponses. Chaque profil a une **plage de score** (de, à, bornes incluses) ; le profil dont la plage contient le score l'emporte. Si plusieurs plages le contiennent, la **priorité** la plus haute l'emporte, puis l'ordre de définition. Le score possible va de la somme des réponses les moins dotées à la somme des mieux dotées de chaque question (300 au plus). Le score est affiché à la répondante seulement si le coach coche « Afficher le score » |
| Égalité | Départagée par la **priorité** du profil (la plus haute l'emporte), puis par l'**ordre de définition** (le premier créé l'emporte). Résultat déterministe : mêmes réponses, même profil |
| Toutes les questions sont obligatoires | Impossible d'atteindre la capture sans une réponse à chaque question |
| Calcul côté serveur, toujours | Le navigateur n'envoie que les **identifiants des réponses** choisies ; le serveur recalcule le profil à partir de la version publiée concernée. Aucun score ni profil envoyé par le navigateur n'est accepté ; les points ne sont jamais envoyés au navigateur (en mode plages, seul le score total est renvoyé, et seulement si le coach a choisi de l'afficher) |
| Équilibre (révisé le 29/11/2026) | Le constructeur affiche le potentiel de chaque profil (points maximum atteignables) et signale un profil peu probable ; information, non bloquante |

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

**Contrôles avant publication** (bloquants, chacun rattaché à son étape du constructeur ; révisé le 29/11/2026) : titre renseigné ; au moins 1 profil, chacun nommé ; au moins une question ; au moins 2 réponses par question ; aucune réponse vide ; **chaque réponse donne au moins 1 point à un profil** (à l'origine : « rattachée à un profil ») ; **chaque profil peut être obtenu** : au moins une réponse lui donne plus de 0 point ; chaque profil a un texte de résultat et une Étiquette ; lien d'appel à l'action en `http(s)` s'il est renseigné ; aucun élément vide dans les listes du résultat ; **mode « par plage de score » (révisé le 30/11/2026)** : les contrôles « chaque réponse donne au moins 1 point à un profil » et « chaque profil peut être obtenu » ne s'appliquent pas (une réponse à 0 point est légitime) ; à la place, bloquants : le score maximum n'est pas nul, chaque profil a une plage valide (de ≤ à), **chaque score possible mène à un profil** (aucun trou) ; non bloquants, signalés : des plages se chevauchent (la priorité tranche), une plage ne peut jamais être obtenue ; capture obligatoire après le résultat : chaque profil a quelque chose à débloquer (liste ou appel à l'action) ; libellé du consentement renseigné ; chaque champ complémentaire a un libellé, une liste de choix en a au moins 2.

**Soumission (écriture dans le CRM)**

| Règle | Comportement |
|---|---|
| Contrat unique | Contact créé ou retrouvé par le **même service d'upsert par e-mail** que `POST /api/contacts` (PRD §6) ; aucun chemin d'écriture concurrent |
| Moment de la capture (révisé le 29/11/2026) | Choisi par quiz : **avant le résultat** (par défaut ; l'ancienne règle « e-mail toujours demandé avant le résultat » devient ce comportement par défaut) ou **après le résultat**, formulaire obligatoire ou facultatif. Après le résultat, une répondante qui ne laisse rien voit son résultat, est comptée comme quiz terminé, et **aucun contact n'est créé**. Une seule capture par participation |
| E-mail | Toujours demandé dès qu'il y a capture ; format validé, normalisé comme en Phase 1 |
| Prénom, nom, téléphone (révisé le 29/11/2026) | Chacun masqué, facultatif ou obligatoire (par défaut : prénom facultatif, nom et téléphone masqués). Ils remplissent la fiche du contact, **sans écraser** un champ déjà renseigné |
| Champs complémentaires (révisé le 29/11/2026) | Jusqu'à 5 par quiz : texte court ou liste de choix, obligatoire ou non. Les réponses sont enregistrées dans l'Activité « Quiz complété » (libellé et valeur), **pas** sur la fiche : ni champ personnalisé, ni nouvelle colonne de contact |
| Nouveau contact | Type Prospect, première Étape du workspace, **origine = le quiz** (une Origine par quiz, nommée d'après lui) |
| Contact existant | Rien n'est écrasé (règle de l'upsert Phase 1 : seuls les champs vides sont complétés) ; son origine est conservée, le quiz reste tracé par l'Activité |
| Étiquette | L'Étiquette du profil obtenu est ajoutée **au moment de la capture** (Activité `tag_added` si elle manquait). Celles d'un précédent passage ne sont jamais retirées |
| Activité | Une Activité `quiz_completed` par participation **capturée** (révisé le 29/11/2026 : « par participation terminée » à l'origine, identique en mode avant le résultat), écrite au moment de la capture, avec dans `metadata` : quiz, version, profil obtenu, points par profil (ou, en mode plages, score et score maximum ; révisé le 30/11/2026), questions et réponses telles qu'affichées, champs complémentaires, moment de la capture, « connu par », UTM, référent |
| Plusieurs passages | Même e-mail, nouveau passage : un seul contact, une nouvelle Activité, compté comme un nouveau quiz terminé |
| Consentement | Distinct de la soumission, facultatif, non coché par défaut. Coché : consentement marketing tracé (date, source = le quiz, **version du texte** affiché). Non coché : le contact est créé et voit son résultat, **sans** consentement marketing. Jamais déduit de l'e-mail seul |
| Origine du trafic | Les paramètres `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content` du lien et le référent sont conservés avec la participation (stockage simple ; le tableau d'attribution est l'épic 2.5) |
| Atomicité | Contact, Étiquette, Activités et participation (ou sa capture, quand elle a lieu après le résultat) réussissent ou échouent ensemble |
| Échec | Message générique (« Une erreur est survenue, réessayez »), réponses conservées à l'écran ; aucune donnée interne exposée |

**Statistiques** (par quiz, scopées au workspace)

| Mesure | Définition |
|---|---|
| Visites | Ouvertures de la page publique, **une par session** de navigation |
| Démarrages | Participations ayant répondu à la première question |
| Quiz terminés | Participations arrivées au résultat, avec ou sans coordonnées (révisé le 29/11/2026 : « soumises avec un e-mail valide » à l'origine, identique en mode avant le résultat) |
| Contacts capturés (nouveau, 29/11/2026) | Participations ayant laissé un e-mail valide |
| Taux de complétion | Quiz terminés / démarrages |
| Taux de capture (nouveau, 29/11/2026) | Contacts capturés / quiz terminés |
| Répartition par profil | Nombre et part de quiz terminés par profil obtenu (identique dans les deux modes de calcul, révisé le 30/11/2026) |
| Origine du trafic | Visites, quiz terminés et contacts capturés par source UTM, à défaut par référent, à défaut « Lien direct » |

Visites et démarrages sont **anonymes** : ni e-mail, ni nom, ni adresse IP en clair, ni identifiant persistant de la personne. Période par défaut : depuis la première publication.

**Page publique — exigences de sécurité** (solution conçue par `architect`, vérifiée par `qa`)
- Aucune donnée d'un autre workspace ni d'un autre quiz : seuls le contenu de la version publiée et le profil de marque sont lisibles ; aucun contact, Étiquette ou statistique exposé
- Le lien ne permet pas de lister les autres quiz ou workspaces
- Limitation de débit **par adresse IP et par quiz** sur la soumission, sur la capture après le résultat (révisé le 29/11/2026) et sur le comptage des visites et démarrages ; protection anti-robot sans friction (pas de captcha visuel au MVP)
- Taille de requête bornée, validation stricte de tous les champs (réponses = identifiants appartenant à la version concernée) ; contenu saisi par le coach affiché sans HTML exécutable
- Mobile d'abord : utilisable d'une main sur un écran de 360 px, sans défilement horizontal

### 2.5 Critères d'acceptation (épic 2.1)

- [ ] Le quiz « Talent Impact » est recréé dans le constructeur (**6 étapes, profils avant les questions**, enregistrement automatique, aperçu mobile dans un cadre de téléphone ; révisé le 29/11/2026), publié, et son lien s'ouvre sur un téléphone sans compte
- [ ] Tant qu'un contrôle bloquant échoue, « Publier » est refusé et chaque problème renvoie à son étape
- [ ] Modifier un quiz publié affiche « modifications non publiées » et ne change pas le lien public avant republication
- [ ] Une participation commencée avant une republication se termine sur sa version ; ses réponses restent identiques sur la fiche et dans les statistiques
- [ ] Brouillon, quiz dépublié ou archivé et adresse inconnue ne montrent aucun contenu du quiz ; dépublier conserve participations et contacts
- [ ] Dupliquer crée un brouillon sans participations ; supprimer annonce l'impact et conserve contacts et Activités
- [ ] Une question à la fois, barre de progression ; un rechargement dans le même onglet reprend à la bonne question
- [ ] *(Révisé le 29/11/2026)* En mode « avant le résultat » (par défaut), le résultat n'apparaît qu'après un e-mail valide ; dans tous les modes, la case de consentement, distincte et facultative, est décochée à l'ouverture
- [ ] *(Nouveau, 29/11/2026)* En mode « après le résultat, facultatif », la répondante voit son résultat complet sans rien laisser : elle est comptée comme quiz terminé, aucun contact ni Activité n'est créé ; si elle envoie le formulaire, contact, Étiquette, consentement et Activité sont écrits à ce moment, une seule fois (un second envoi est refusé)
- [ ] *(Nouveau, 29/11/2026)* En mode « après le résultat, obligatoire », titre et texte s'affichent tout de suite ; listes et appel à l'action ne sont reçus par le navigateur qu'après l'envoi du formulaire
- [ ] *(Nouveau, 29/11/2026)* Prénom, nom et téléphone suivent leur réglage (masqué, facultatif, obligatoire) ; un champ obligatoire vide ou un champ masqué envoyé est refusé ; un contact existant n'a aucun champ renseigné écrasé ; les réponses aux champs complémentaires (5 au plus) figurent dans l'Activité et nulle part ailleurs
- [ ] Le profil est recalculé côté serveur à partir des identifiants de réponses ; un score ou un profil forgé par le navigateur est sans effet ; **profil au plus haut total de points** (révisé le 29/11/2026), égalité départagée par priorité puis ordre de définition (testé)
- [ ] *(Nouveau, 29/11/2026)* Une version publiée avant la refonte donne exactement le même profil qu'avant pour les mêmes réponses ; une participation commencée sur elle se termine normalement
- [ ] *(Nouveau, 30/11/2026)* Le coach choisit le mode de calcul par quiz ; sans choix, un quiz (existant ou nouveau) est en mode points par profil et un quiz publié avant ce mode donne exactement le même profil qu'avant. Changer de mode puis revenir retrouve tous les points et toutes les plages saisis
- [ ] *(Nouveau, 30/11/2026)* En mode « par plage de score », le profil est celui dont la plage contient le score, recalculé côté serveur à partir des identifiants de réponses ; plusieurs plages possibles : priorité puis ordre de définition (testé aux bornes) ; un score ou une plage forgés par le navigateur sont sans effet
- [ ] *(Nouveau, 30/11/2026)* En mode plages, « Publier » est refusé tant qu'un profil n'a pas de plage valide, qu'un score possible ne mène à aucun profil ou que le score maximum est nul, chaque problème renvoyant à son étape ; un chevauchement est signalé sans bloquer ; en mode points par profil, aucun contrôle de plage
- [ ] *(Nouveau, 30/11/2026)* « Afficher le score » coché : la répondante lit « Votre score : X / max » avec son résultat (aperçu, page publique, capture obligatoire après le résultat comprise) ; décoché, aucun score ni point n'est envoyé au navigateur
- [ ] *(Nouveau, 30/11/2026)* L'Activité « Quiz complété » d'un quiz en mode plages affiche le score et son maximum (le mode est consigné) ; les Activités antérieures s'affichent comme avant ; dupliquer un quiz copie mode, points, plages et choix d'affichage ; les statistiques sont inchangées
- [ ] *(Nouveau, 29/11/2026)* « Publier » est refusé tant qu'une réponse ne donne aucun point ou qu'un profil ne reçoit de points d'aucune réponse ; le potentiel de chaque profil est affiché dans le constructeur
- [ ] E-mail inconnu : contact Prospect, première Étape, origine = le quiz, Étiquette du profil, Activités `contact_created`, `tag_added` et `quiz_completed`
- [ ] E-mail existant : aucun doublon, aucun champ renseigné écrasé, origine inchangée, Étiquette ajoutée, nouvelle Activité `quiz_completed`
- [ ] Consentement coché : date, source et version du texte tracées ; non coché : contact créé sans consentement marketing
- [ ] UTM, référent et « Comment nous avez-vous connu ? » se retrouvent dans l'Activité `quiz_completed` ; les liens de partage par canal portent des UTM pré-remplis
- [ ] Sur la fiche, « Quiz complété : <quiz> — profil <X> » se déplie et affiche questions et réponses, points par profil et champs complémentaires (révisé le 29/11/2026)
- [ ] La page de résultat affiche titre, texte, listes facultatives (forces, axes de progrès, recommandations, révisé le 29/11/2026) et bouton d'action, aux couleurs du profil de marque
- [ ] Statistiques : visites (une par session), démarrages, terminés, **contacts capturés**, taux de complétion, **taux de capture** (révisé le 29/11/2026), répartition par profil, origine du trafic, cohérents avec un parcours de test ; rien de personnel stocké pour visites, démarrages et participations
- [ ] Isolation : un membre du workspace A ne peut ni lire, ni modifier, ni voir les statistiques d'un quiz de B ; une soumission sur un quiz de A n'écrit que dans A
- [ ] Une rafale de soumissions ou de captures (même IP, même quiz) est limitée sans écriture ; une requête trop grosse ou malformée est refusée
- [ ] Viewer : lecture seule ; éditeur : création, duplication, modification, publication ; admin : dépublication, archivage, restauration, suppression, profil de marque
- [ ] Toute l'interface, publique comprise, est en français, avec le vocabulaire officiel (PRD §7)

### 2.6 Hors périmètre (épic 2.1)

- IA (génération de questions ou de résultats)
- Quotas et offres d'abonnement (limites de quiz ou de participations)
- Thèmes graphiques multiples, polices, domaine personnalisé, marque blanche : seul le mini profil de marque existe
- Coefficient par question, logique conditionnelle entre questions *(révisé le 29/11/2026 : les points par profil entrent dans le périmètre ; révisé le 30/11/2026 : le mode « plages » (score global comparé à des seuils) et l'affichage du score à la répondante entrent aussi dans le périmètre, voir ADR 006)*. Restent hors périmètre : points négatifs, score affiché en mode points par profil, score moyen dans les statistiques
- Questions à choix multiple ou à texte libre (voir question ouverte 1)
- Images dans les questions et les réponses
- Import d'un quiz existant (le quiz est recréé à la main)
- Intégration dans un site externe (iframe, script) : lien public de la plateforme uniquement
- Envoi du résultat par e-mail et déclenchement d'une séquence (Phase 3)
- ~~Choix du moment de la capture~~ : **entré dans le périmètre le 29/11/2026** (avant ou après le résultat). Restent hors périmètre : capture avant le quiz, champs personnalisés du CRM alimentés par le quiz, envoi du résultat par e-mail
- Tableau d'attribution multi-sources (épic 2.5) ; tests A/B ; modèles de quiz
- Changement automatique d'Étape ou de Type selon le profil

### 2.7 Écarts avec les références

- **Aperçu** (`/apercu/lead-magnets/quiz`) : il montre des éléments non livrés (choix du moment de capture, score calculé, séquence « Résultats du quiz », étiquette générique « Quiz terminé », origine « Quiz en ligne », code `<iframe>`, « points au profil ») et ne montre pas encore : étape Informations, profil de marque, priorité et Étiquette par profil, appel à l'action par profil, « Comment nous avez-vous connu ? », modifications non publiées, liens de partage par canal.
- **Leadora** : *(révisé le 29/11/2026)* étapes « Profils » puis « Questions » reprises dans cet ordre, avec les points par profil, le potentiel par profil et les listes forces / axes de progrès / recommandations ; étape « Design » réduite au profil de marque du workspace (hors constructeur) ; quotas, thèmes, choix multiple, images, description et couleur de profil, capture avant le quiz et lien de politique de confidentialité non repris. *(Révisé le 30/11/2026 : le mode « plages » est repris, avec affichage facultatif du score ; points négatifs (−100 à 100) et score en mode profils non repris.)* Le moment de capture diffère : Leadora propose « avant le quiz » ou « après les questions » ; ici « avant le résultat » ou « après le résultat ».

### 2.8 Questions ouvertes

**Tranchées le 28/11/2026 : les cinq recommandations ci-dessous sont retenues** (voir `docs/JOURNAL.md`). Elles font désormais partie des règles de l'épic ; le point 3 reste à confirmer techniquement par l'agent `architect`.

1. **Questions à choix multiple** (recommandé : choix unique seulement au MVP ; le choix multiple complique la règle majoritaire et l'égalité).
2. **Couleur de marque** (recommandé : une des 8 teintes de la palette de la plateforme au MVP, contraste garanti et cohérent avec `code-style.md` ; couleur libre plus tard).
3. **Écriture depuis la page publique** : aucun utilisateur connecté (recommandé : le service d'upsert reçoit, côté serveur, un contexte de workspace déduit du quiz publié, plutôt qu'un appel HTTP à `POST /api/contacts` avec clé d'API ; point ouvert du Journal du 22/10).
4. **Texte du consentement** (recommandé : libellé par défaut qui ne promet pas l'envoi du résultat par e-mail, aucun envoi avant la Phase 3 ; modifiable par quiz, chaque modification crée une nouvelle version du texte).
5. **Étape des nouveaux contacts** (recommandé : première Étape du workspace au MVP, plutôt qu'une Étape choisie par quiz).

---

## 3. Épic 2.5 — Attribution (UTM)

**Statut : cadrage rédigé le 30/11/2026 par l'agent `product`, recommandations à valider par l'utilisateur (§3.9).** Taille estimée : **M** (le plus gros du travail est la page et la règle de canal ; la collecte existe déjà).

### 3.1 Problème et objectif

Medo partage son quiz sur Facebook, WhatsApp, par e-mail, mais ne sait pas quel canal lui amène des contacts, ni lesquels deviennent clients. Depuis 2.1, la plateforme **collecte déjà** tout ce qu'il faut (UTM, site référent, « Comment nous avez-vous connu ? ») mais ne l'affiche que par quiz et en valeurs brutes (`fb`, `Facebook`, `l.facebook.com` comptés séparément).

**Objectif :** relier chaque contact à un **canal d'arrivée lisible** (Facebook, WhatsApp…), le garder sur sa fiche, et répondre en une page à « d'où viennent mes contacts, et lesquels deviennent clients ? ».

**Vocabulaire (PRD §7 : aucun terme concurrent).** *Origine* reste ce qui existe (le module qui a créé le contact : « Quiz : Talent Impact », « Import manuel », « Saisie manuelle »). **Canal** est un terme **nouveau**, complémentaire : le chemin par lequel la personne est arrivée (Facebook, WhatsApp…). L'interface dit « Canal », « Campagne » (= `utm_campaign`), « Support » (= `utm_medium`, libellé de la maquette), « Lien tracké ». « Attribution » est le nom de la page (déjà dans la navigation). À ajouter au PRD §7 seulement sur demande explicite de l'utilisateur.

### 3.2 Utilisateurs et parcours

| Qui | Accès |
|---|---|
| Admin, éditeur | Lire la page Attribution, la fiche, le filtre ; générer des liens trackés |
| Lecture seule | Tout lire (page, fiche, filtre) ; générer un lien (aucune écriture en base) |
| Répondante | Aucun changement pour elle ; **aucun cookie ni identifiant persistant ajouté** |

**A. Partager.** Le coach ouvre « Créer un lien tracké » (page Attribution), choisit un quiz publié, un canal et un nom de campagne, copie le lien. (Les liens par canal de l'étape Publication du quiz existent déjà ; ce générateur ajoute le nom de campagne libre.)
**B. Arriver.** La répondante passe le quiz ; rien ne change pour elle.
**C. Lire.** Le coach ouvre Attribution : un tableau « Du canal au client » pour la période choisie, puis le détail par campagne. Depuis une ligne, « Voir les contacts » ouvre la Liste filtrée sur ce canal.
**D. Retrouver.** Sur la fiche, une ligne « Canal » (lecture seule) à côté de l'Origine ; dans le fil, le détail de « Quiz complété » montre le canal de **ce** passage.

### 3.3 Règles métier

**(a) Définition d'un canal — liste fermée, calculée, jamais saisie à la main**

Canaux : **Facebook, Instagram, WhatsApp, E-mail, LinkedIn, YouTube, TikTok, Recherche** (Google, Bing…), **Recommandation** (bouche-à-oreille, parrainage), **Site web** (un autre site qui renvoie vers le lien), **Autre**, **Lien direct**, et **Non attribué** (contact créé hors capture : import, saisie manuelle).

Règle de décision, **dans cet ordre, le premier qui s'applique gagne** (comme l'existant « UTM > référent > lien direct », complété par « connu par ») :

| # | Donnée | Résultat |
|---|---|---|
| 1 | `utm_source` reconnu après normalisation | le canal correspondant |
| 2 | `utm_source` présent mais inconnu | si `utm_medium` est reconnu (ex. `email`) : ce canal ; sinon **Autre** (la valeur brute reste visible en détail) |
| 3 | Pas d'UTM : site référent reconnu (ex. `l.facebook.com`, `instagram.com`, `google.*`) | le canal correspondant ; hôte inconnu : **Site web** (hôte en détail) ; l'hôte de la plateforme elle-même est ignoré |
| 4 | Ni UTM ni référent : réponse « Comment nous avez-vous connu ? » reconnue | le canal correspondant, **marqué « déclaré »** (c'est une déclaration, pas une mesure) |
| 5 | Rien de tout cela | **Lien direct** |

**Normalisation :** minuscules, sans accents ni espaces superflus ; alias courants (`fb`, `face`, `ig`, `insta`, `wa`, `whatsapp.com`, `mail`, `newsletter`, `google`, `linkedin.com`, `youtu.be`, `bouche à oreille`, `parrainage`…). Les choix de « connu par » sont libres (le coach les écrit) : ils sont reconnus par les **mêmes alias** ; non reconnu ou « Autre » = règle 5. La liste des alias est dans le code (modifiable par une évolution, pas par l'utilisateur au MVP). Le canal est **calculé** depuis les valeurs brutes déjà stockées : changer un alias corrige l'historique des passages.

**(b) Unité d'attribution : les deux, avec un rôle chacune**

| Unité | Rôle | Stockage |
|---|---|---|
| **Par passage** (visite, démarrage, participation) | Entonnoir « visites → démarrages → terminés → capturés » par canal et par campagne | Aucun : calculé à la lecture depuis `quiz_visits` et `quiz_submissions` |
| **Par contact, premier contact** | « Nouveaux contacts » et « Clients » par canal ; filtre de la Liste ; ligne « Canal » de la fiche | Le **canal et la campagne du passage qui a créé le contact**, figés sur le contact (stockage : `architect`) |

Le **dernier contact** (last touch) n'est pas stocké : chaque Activité `quiz_completed` porte le canal de son passage (§3.3 c), donc il se lira plus tard sans rien recalculer. Pas de multi-touch.

**(c) Quand le canal est figé, et un contact qui repasse par un autre canal**

- Le canal d'un contact est figé **à sa création** par une capture (même moment que son Origine). Un contact créé hors capture (import, saisie manuelle) n'a pas de canal : « Non attribué ».
- Un contact **existant** qui repasse (même e-mail, autre canal) : son canal **n'est jamais modifié**, y compris s'il était « Non attribué » (un contact importé il y a deux ans n'est pas « arrivé par Facebook » : fausser la date de son premier contact serait un écrasement silencieux). Le nouveau passage est tracé par l'Activité `quiz_completed` existante, dont le `metadata` gagne le champ `channel` (et `campaign`) : **pas de nouveau type d'Activité**, le changement est visible et daté dans le fil.
- Il compte dans l'entonnoir (terminés, capturés) du canal **du passage**, mais pas dans « Nouveaux contacts » (il n'est pas nouveau).
- Aucune modification manuelle du canal au MVP.
- **Contacts déjà capturés avant 2.5** : canal recalculé une fois, depuis le `metadata` de leur **plus ancienne** Activité `quiz_completed` (les valeurs y sont). Import et saisie manuelle : Non attribué. *(Précisé le 30/11/2026, ADR 007 : la reprise ne vise que les contacts **créés** par un quiz ; un contact importé qui a repassé par un quiz reste « Non attribué ».)*

**(d) Ce que montre la page « Attribution »**

- **Période** : le **sélecteur du tableau de bord réutilisé tel quel** (mêmes choix, même valeur par défaut, même fuseau Paris). Toute la page suit la période.
- **Tableau « Du canal au client »** (une ligne par canal ayant au moins une donnée, trié par nouveaux contacts décroissants, barres comme la maquette) :

| Colonne | Définition | Unité |
|---|---|---|
| Visites | Ouvertures de la page publique du quiz (une par session) | passage |
| Démarrages | Participations ayant répondu à la première question | passage |
| Terminés | Participations arrivées au résultat | passage |
| Capturés | Participations ayant laissé un e-mail valide | passage |
| Nouveaux contacts (barre) | Contacts **créés** dans la période dont le premier canal est celui-ci | contact |
| Clients | Parmi ces nouveaux contacts, ceux dont le Type est aujourd'hui **Client ou Élève** | contact |
| Conversion | Clients / Nouveaux contacts | contact |

  *(Précisé le 30/11/2026, ADR 007 : les colonnes « passage » utilisent le canal **observé** (UTM, référent, lien direct), car « Comment nous avez-vous connu ? » n'existe que sur les participations capturées ; le canal « déclaré » ne porte que « Nouveaux contacts », le filtre et la fiche. Un `utm_medium` reconnu sans `utm_source` donne aussi son canal. « Élève » = Type `student`.)*
  Les colonnes « passage » couvrent les quiz seulement (seul module de capture existant) ; « Nouveaux contacts » couvrira chaque futur module qui écrit via le contrat unique. Ligne « Total » en pied ; ligne « Non attribué » pour les contacts hors capture. Une infobulle explique la différence passage / contact (un même contact peut avoir plusieurs passages).
- **Détail par campagne** : second tableau, mêmes colonnes, une ligne par couple (canal, campagne `utm_campaign`) ; les passages sans campagne sont regroupés en « Sans campagne ».
- **Retirés de la maquette** : colonnes « Rendez-vous » et « rdv vers client » (Phase 4), bloc « Publications qui amènent le plus de contacts » (Phase 5), toutes données fictives. Remplacés par « Capture vers client » = Conversion ci-dessus.
- **Filtre de la Liste des contacts** : « Canal » (choix multiple, y compris Non attribué), combinable avec Type, Origine, Étiquette, Étape ; enregistrable dans un Segment ; lien « Voir les contacts » depuis une ligne du tableau.
- **Statistiques d'un quiz** : le bloc « Origine du trafic » utilise désormais les mêmes canaux (cohérence), au lieu de la source UTM brute.

**(e) Liens trackés**

- **Génération** : choix d'un quiz **publié**, d'un canal (préremplit source et support : facebook/social, instagram/social, whatsapp/messagerie, e-mail/email, linkedin/social, youtube/video, autre : saisie libre) et d'un nom de campagne ; l'URL est `…/q/<adresse>?utm_source=…&utm_medium=…&utm_campaign=…`. L'aperçu affiche « Canal reconnu : Facebook » avant copie. Aucun enregistrement en base, aucun raccourcisseur d'adresse.
- **Nommage des campagnes** : saisie libre transformée en minuscules, sans accents, tirets à la place des espaces (« Reconversion octobre » → `reconversion-octobre`), 100 caractères au plus (limite déjà appliquée à la collecte). Par défaut, la campagne d'un lien de l'étape Publication reste l'adresse du quiz (existant).
- Réutilise `quiz-builder.ts` (liens par canal) et la maquette `tracked-link-builder.tsx`.

**Sécurité et vie privée.** Lecture seule : aucun nouveau chemin d'écriture ; `POST /api/contacts` et le service d'upsert gardent leur contrat (le canal est déduit côté serveur des données déjà reçues de la page publique, jamais envoyé par le navigateur sous forme de canal). Toute requête filtrée par `workspaceId`. Aucune donnée personnelle dans les agrégats. Pas de cookie, pas de suivi inter-sessions : un visiteur qui revient par un autre lien est un nouveau passage.

### 3.4 Écrans

1. **Attribution** (`/attribution`, remplace `/apercu/attribution` ; badge « aperçu » retiré de la navigation) : en-tête + sélecteur de période, tableau « Du canal au client », détail par campagne, « Créer un lien tracké ». Direction visuelle : la maquette validée. États : vide (« Aucune donnée sur cette période » avec renvoi vers la publication d'un quiz), chargement, erreur.
2. **Fiche contact** : ligne « Canal » (avec « déclaré » le cas échéant et la campagne) ; fil : canal du passage dans le détail de « Quiz complété ».
3. **Liste** : filtre « Canal ».

### 3.5 Cas limites

- `utm_source=Facebook `, `FB`, `fb.com` → tous Facebook ; `utm_source=n'importe-quoi` → Autre (valeur brute en détail), jamais une ligne par valeur inventée ; valeur trop longue ou contenant du HTML : déjà bornée et affichée comme texte.
- WhatsApp et applications mobiles n'envoient souvent aucun référent : sans UTM, le passage tombe en « Lien direct » (c'est pourquoi les liens trackés et « connu par » existent). Dit dans l'infobulle.
- Passage sans capture (« après le résultat, facultatif », rien laissé) : compté dans visites, démarrages, terminés ; pas de contact, pas dans Nouveaux contacts.
- Quiz supprimé : ses visites et participations disparaissent des colonnes « passage » ; les contacts, leur canal et les Activités sont conservés (cohérent avec la règle de suppression de 2.1). Le total « passage » peut donc être inférieur à l'historique réel ; mentionné dans l'infobulle.
- Période sans donnée ; contact dont le canal figé n'existe plus dans la liste de canaux (alias retiré) : affiché « Autre ».
- Le canal figé d'un contact ne bouge pas si un alias change ; le canal de ses passages, calculé, oui. Écart accepté, signalé ici.
- Taux au dénominateur nul : « — », jamais 0 % ni division par zéro.
- Contacts d'un autre workspace : jamais visibles (tableau, filtre, comptes).

### 3.6 Critères d'acceptation (épic 2.5)

- [ ] `fb`, `Facebook`, ` FACEBOOK ` et le référent `l.facebook.com` donnent le canal Facebook ; une source inconnue donne Autre ; sans UTM ni référent, « connu par » reconnu donne le canal déclaré, sinon Lien direct ; la priorité UTM > référent > « connu par » > lien direct est testée
- [ ] Un contact créé par un quiz porte, sur sa fiche, le canal et la campagne de ce passage ; un contact importé ou saisi à la main affiche « Non attribué »
- [ ] Un contact existant qui repasse par un autre canal garde son canal d'origine ; le nouveau passage apparaît dans son fil avec son canal ; aucun doublon, aucun champ écrasé
- [ ] Les contacts déjà capturés par un quiz avant 2.5 reçoivent leur canal depuis leur plus ancien passage ; aucun contact importé ne reçoit de canal
- [ ] La page Attribution, pour la période choisie (sélecteur du tableau de bord), affiche par canal : visites, démarrages, terminés, capturés, nouveaux contacts, clients, conversion ; les totaux sont **cohérents avec les statistiques des quiz** sur la même période (testé sur un parcours connu)
- [ ] Le détail par campagne regroupe les passages par (canal, campagne) et « Sans campagne » ; un taux à dénominateur nul affiche « — »
- [ ] Le filtre « Canal » de la Liste est combinable avec les filtres existants et les Segments, et « Voir les contacts » ouvre la Liste filtrée sur le canal de la ligne
- [ ] Le générateur de lien produit une URL valide avec UTM normalisés et affiche le canal reconnu ; le quiz doit être publié ; la campagne est normalisée (minuscules, sans accents, tirets, 100 caractères)
- [ ] Le bloc « Origine du trafic » d'un quiz utilise les mêmes canaux que la page Attribution
- [ ] Aucune donnée fictive, aucune colonne Rendez-vous, aucun bloc Publications ; la navigation ne porte plus le badge « aperçu » pour Attribution
- [ ] Isolation : un membre du workspace A ne voit ni agrégat, ni contact, ni canal du workspace B ; viewer, éditeur et admin lisent la page
- [ ] Aucun cookie ni identifiant persistant ajouté ; aucun nouveau chemin d'écriture dans le CRM ; interface entièrement en français, 360 px sans défilement horizontal de la page (le tableau défile dans son cadre)

### 3.7 Hors périmètre du MVP (« plus tard »)

- **Dernier contact / multi-touch**, parcours multi-passages d'un même contact (la donnée sera lisible dans les Activités)
- Colonne **Rendez-vous** et taux capture → rendez-vous (Phase 4) ; bloc **Publications** et liens trackés de publications (Phase 5)
- Revenus, coût par canal, retour sur investissement
- Canaux ou alias **personnalisés** par le coach ; registre ou archivage de campagnes ; correction manuelle du canal d'un contact ; recalcul des canaux figés après changement d'alias
- Raccourcisseur d'adresses, QR codes, export du tableau, graphique d'évolution dans le temps
- Pixel, cookie ou suivi inter-sessions (RGPD)
- Autres sources que le quiz dans les colonnes « passage » : formulaire d'opt-in (2.2, mis de côté), webinaire, challenge s'y brancheront par le même contrat

### 3.8 Plus petit lot utile (MVP rapide)

**Lot 1, indispensable :** règle de canal + canal figé à la création + reprise des contacts existants + fiche + page Attribution (tableau par canal, période) + filtre « Canal » de la Liste. **Lot 2, coupable sans regret, livré en dernier :** détail par campagne et générateur de lien (les liens par canal de l'étape Publication couvrent déjà le besoin de base). Les critères sur campagne et générateur sont cochés seulement si le lot 2 est livré.

### 3.9 Points à faire valider par l'utilisateur

1. **Canal = liste fermée calculée** (§3.3 a), avec « connu par » en dernier recours seulement et marqué « déclaré ».
2. **Premier contact figé sur le contact**, passages calculés ; dernier contact et multi-touch plus tard (§3.3 b, c). Un contact existant n'est jamais rattaché à un nouveau canal, même « Non attribué ».
3. **Contacts existants** : reprise des quiz déjà capturés depuis leurs Activités ; import et saisie manuelle restent « Non attribué ».
4. **Colonnes** : sans Rendez-vous ni Publications ; « Clients » = Type Client ou Élève ; nouveau terme **Canal** (§3.1).
5. **Périmètre** : lot 1 seul d'abord, ou lot 1 + lot 2 (campagnes et générateur) dans l'épic (§3.8).

---

*À utiliser avec `docs/phases/phase-2-spec-technique.md` (à produire par l'agent `architect`) pour l'implémentation.*
