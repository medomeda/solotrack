# ADR 005 — Quiz : profils d'abord, points par profil, capture avant ou après le résultat

**Statut** : Acceptée (validée par l'utilisateur le 2026-11-29 : « ok pour tout » sur les 3 points ; migration `0003_quiz_capture` appliquée)
**Date** : 2026-11-29
**Complète / révise** : ADR 004 (module Quiz, acceptée). Révise ADR 004 §1 (forme du contenu), §4 (« les réponses ne
sont pas stockées sur la participation ») et §7 (une seule transaction à la soumission). Le reste de l'ADR 004 est inchangé.
**Référence non normative** : Leadora (`scoring.service.ts` : `profilePoints`, `profilePotential`, `validateForPublish` ;
`CaptureConfig`), lu sans modification.

## Contexte

L'épic 2.1 est livré (commit `91540bf`). Le 2026-11-29, l'utilisateur demande une refonte et **tranche quatre points**
(consignés au Journal, non rediscutés ici) :

1. Profils définis **avant** les questions ; scoring « points par profil » : chaque réponse donne 0 à 10 points (entiers)
   à un ou plusieurs profils ; plus haut total gagnant ; égalité : priorité puis ordre de définition. Pas de coefficient
   de question, pas de mode « plages ». Contrôles : chaque profil obtenable (une réponse au moins lui donne > 0), chaque
   réponse donne au moins un point ; potentiel par profil affiché dans le constructeur.
2. Page de résultat par profil : titre, texte, Étiquette, appel à l'action, et (à proposer) forces / axes de progrès /
   recommandations.
3. Capture : moment choisi par quiz, « avant le résultat » (e-mail obligatoire, comportement actuel) ou « après le
   résultat » (formulaire sous le résultat, obligatoire ou facultatif ; sans coordonnées, la participation est comptée,
   aucun contact créé). E-mail toujours demandé quand on capture ; prénom, nom, téléphone : masqué / facultatif /
   obligatoire, ils remplissent la fiche sans rien écraser ; jusqu'à 5 champs complémentaires (texte court ou liste de
   choix) enregistrés dans le `metadata` de l'Activité ; « Comment nous avez-vous connu ? » conservé.
4. Aperçu mobile dans un vrai cadre de téléphone (interface seulement, sans effet sur le modèle).

Contraintes héritées : les versions publiées (`quiz_versions.content`, schéma v1) sont **immuables** ; une participation
reste liée à sa version ; le navigateur n'envoie que des identifiants de réponses ; un seul chemin d'écriture vers le CRM
(`upsertContactInTx`) ; la participation reste une donnée anonyme (pas de `contact_id`).

## Décision

### 1. Contenu `schemaVersion: 2` (forme exacte : spec Phase 2 §3)

- **Réponse** : `profileId` est remplacé par `profilePoints: [{ profileId, points }]` (entiers 0 à 10, au plus un
  élément par profil, 8 au plus). Un point à 0 est admis en brouillon (curseur remis à zéro) et sans effet.
- **Profil** : inchangé (`id`, `name`, `priority`, `tagId`, `resultTitle`, `resultText`, `ctaLabel`, `ctaUrl`) plus
  trois listes **facultatives** `strengths`, `improvements`, `recommendations` (0 à 5 éléments de 200 caractères, texte
  simple), affichées sous le texte du résultat seulement si elles sont remplies. Retenu de Leadora pour donner de la
  matière au résultat sans le transformer en rapport ; pas de champ « description » ni de couleur de profil (sobriété).
- **Capture** : `mode` ∈ `before_result` | `after_result_required` | `after_result_optional` (une seule énumération :
  aucun état incohérent du type « avant le résultat mais facultatif ») ; `fields.firstName|lastName|phone` ∈
  `hidden` | `optional` | `required` ; `extraFields` (≤ 5, union discriminée `text` | `choice`, identifiant UUID,
  libellé, obligatoire ou non, 2 à 10 choix pour une liste) ; `text`, `consentLabel`, `heardFrom` conservés. L'e-mail
  n'est pas configurable : il est toujours demandé dès qu'il y a capture.
- **Conversion v1 → v2 à la lecture** (`parseStoredQuizContent`) : union discriminée sur `schemaVersion` ; une v1 est
  validée par le schéma v1 **figé** (`quiz-content-v1.ts`) puis convertie : `profileId` → `[{ profileId, points: 1 }]`
  (`null` → `[]`), listes de résultat `[]`, `mode: "before_result"`, `firstName: "optional"`, `lastName` et `phone`
  `"hidden"`, `extraFields: []`. **Aucune réécriture SQL du jsonb** : les versions v1 restent v1 en base et sont
  converties à chaque lecture ; un brouillon v1 est réécrit en v2 au prochain enregistrement automatique. L'écriture
  n'accepte que la v2. Le résultat est **identique** : 1 point par réponse au profil rattaché équivaut au comptage
  majoritaire v1, avec le même départage (test de non-régression sur une version v1 réelle).
- Comparaison brouillon / dernière version à la publication : sur le contenu **converti** ; une v1 convertie sans
  modification n'engendre donc pas de nouvelle version.

### 2. Moteur (fonctions pures, `src/lib/quiz-engine.ts`)

- `computeResult(content, answerIds)` : mêmes validations (exactement une réponse par question, identifiants connus, pas
  de doublon) ; score d'un profil = somme des `points` des réponses choisies (entrées vers un profil inconnu ignorées) ;
  renvoie `{ profileId, answers, scores }`.
- `pickProfile(profiles, scores)` : plus haut total, puis priorité la plus haute, puis plus petit index. Déterministe.
- `profilePotential(content)` : pour chaque profil, somme sur les questions du maximum de points qu'il peut y recevoir
  (choix unique), et part relative ; affiché dans le constructeur (étapes Profils et Questions), **non bloquant** :
  un profil sous 50 % du potentiel le plus élevé est signalé « peu probable ».
- L'obtenabilité est le critère décidé par l'utilisateur (une réponse lui donne > 0), nécessaire mais pas suffisant en
  théorie (un profil peut être toujours dominé) : l'indicateur de potentiel couvre ce cas sans calcul combinatoire.

### 3. Contrôles avant publication

Rattachés à six étapes (`informations`, `profils`, `questions`, `resultats`, `capture`) ; nouveaux codes :
`ANSWER_WITHOUT_POINTS` (remplace `ANSWER_WITHOUT_PROFILE`), `ANSWER_UNKNOWN_PROFILE`, `RESULT_ITEM_EMPTY`,
`EXTRA_FIELD_LABEL_EMPTY`, `EXTRA_FIELD_TOO_FEW_OPTIONS`, `EXTRA_FIELD_OPTION_INVALID`, `CAPTURE_NOTHING_LOCKED` ;
`PROFILE_UNREACHABLE` passe à l'étape Questions (c'est là qu'on le corrige). Liste complète : spec §5.

### 4. Flux public quand la capture est après le résultat

- `complete` : réponses seulement (ni e-mail ni coordonnées ; un bloc `contact` est **refusé** dans ce mode, et
  **exigé** dans le mode avant le résultat). Le serveur calcule le profil, passe la participation à `completed` avec
  `profile_id` et `answer_ids`, **sans rien écrire dans le CRM**, et renvoie le résultat et l'identifiant de la
  participation (`submissionId`, UUID non devinable, gardé en `sessionStorage`).
  - `after_result_optional` : résultat complet.
  - `after_result_required` : titre et texte seulement (principe 70/30 : la valeur reste suffisante seule) ; les
    listes et l'appel à l'action ne sont **pas envoyés** au navigateur avant la capture (rien à contourner côté client).
- `capture` (nouvel événement) : `{ sessionId, submissionId, contact, website }`. Une transaction : participation de
  (workspace du quiz, quiz, session, id) **terminée et non capturée**, verrouillée `FOR UPDATE` ; terminée depuis moins de
  24 h et plus de 2 s ; contenu de **sa** version relu ; coordonnées validées contre la configuration de cette version
  (champ masqué fourni, champ obligatoire manquant, choix hors liste → 400) ; puis, exactement comme la soumission
  actuelle : `upsertContactInTx` (rien d'écrasé), Étiquette du profil (`tag_added` si créée), consentement,
  `quiz_completed` construit depuis `answer_ids` et la version ; enfin `captured_at = now()`, `heard_from`, avec
  `where captured_at is null`. **Une seule capture par participation** ; une seconde → 409.
- Mêmes protections que `complete` : méthode, `Content-Type`, `Origin`, limite globale par IP, taille ≤ 16 Ko, Zod
  strict, quiz publié, champ piège, et un compteur dédié `quiz-capture:<quizId>:<ipHash>` (30 / 10 min).
- Mode avant le résultat : inchangé dans son principe (`complete` avec `contact`, une transaction) ; `captured_at` et
  `completed_at` y sont posés ensemble.

### 5. Migration additive `0003_quiz_capture` (plan : spec §9 bis)

Sur `quiz_submissions` : `answer_ids uuid[]` et `captured_at timestamptz`, nullables ; CHECK `quiz_submissions_captured_ck`
et `quiz_submissions_answer_ids_ck` ; index partiel des captures ; **reprise** `captured_at = completed_at` des
participations terminées existantes (toutes capturées avant le résultat en v1).

- **Pourquoi `captured_at`** plutôt qu'un statut `captured` : le statut `completed` garde son sens (profil calculé,
  résultat vu) et ses index ; l'unicité de la capture tient dans une mise à jour conditionnée ; la période des
  statistiques de capture a sa propre date ; le CHECK des statuts ne change pas.
- **Pourquoi `answer_ids`** (révise ADR 004 §4) : en capture différée, l'Activité doit restituer les réponses alors que
  le contact n'existe pas encore. Les faire renvoyer par le navigateur obligerait à faire confiance à des réponses non
  rejouables (un passage forgé pourrait afficher d'autres réponses que celles qui ont produit le profil). Les figer côté
  serveur est sûr et reste anonyme (identifiants de réponses, aucun lien vers une personne). Effet secondaire utile :
  statistiques par réponse possibles plus tard. Colonne remplie dans les deux modes, par uniformité.

### 6. Statistiques et fil d'activité

- « Quiz terminés » = participations arrivées au résultat (avant : « soumises avec un e-mail », identique en mode avant
  le résultat). Nouvel indicateur **« Contacts capturés »** (`captured_at` dans la période) et **taux de capture**
  (capturés / terminés) ; colonne « capturés » dans l'origine du trafic. Répartition par profil : sur les terminés.
- Activité `quiz_completed` : écrite **à la capture** (donc absente pour une répondante qui ne laisse rien), même
  libellé ; `metadata` enrichi de `profileScores`, `extraFields` (libellé et valeur tels qu'affichés), `captureMode`,
  `completedAt`, `capturedAt`. Lecture défensive des anciennes Activités.

## Alternatives écartées

- **Statut `captured`** dans `QUIZ_SUBMISSION_STATUSES` : modifie le CHECK des statuts et l'index partiel, et confond
  « a vu son résultat » et « a laissé son e-mail » dans une même colonne.
- **Réponses renvoyées par le navigateur à la capture** : voir §5.
- **Réécriture SQL des versions v1 en v2** : contredit l'immuabilité des versions ; la conversion à la lecture suffit.
- **Deux champs `position` + `required`** (Leadora) : autorise un état incohérent (avant le résultat et facultatif).
- **Résultat entièrement masqué tant que la capture obligatoire n'est pas faite** : contraire au principe 70/30 ; c'est
  alors le mode « avant le résultat ».
- **Champs complémentaires dans des colonnes ou des champs personnalisés du CRM** : exclu par l'utilisateur.

## Conséquences

- `quizContentSchema` passe en v2 ; le schéma v1 est figé et ne sert qu'à la lecture. Tout consommateur
  (constructeur, aperçu, duplication avec remappage des `profilePoints`, page publique, statistiques) lit du v2.
- Le corps de `complete` change de forme (coordonnées regroupées dans `contact`) : acceptable car le quiz n'est pas
  encore en production (recette en attente). Une page publique ouverte pendant le déploiement renverra une erreur
  générique ; un rechargement suffit.
- Une répondante peut désormais lire son résultat sans laisser d'e-mail : le quiz peut produire des terminés sans
  contact. Le critère « le résultat n'apparaît qu'après un e-mail valide » ne vaut plus que pour le mode par défaut.
- Retour arrière du **code** après enregistrement de contenus v2 : l'ancien code ne lit pas la v2 (quiz indisponibles).
  Revenir au code v1 exigerait un script de conversion v2 → v1 (perte des points, listes et champs). Le retour arrière
  de la **base** est, lui, sans risque (spec §9 bis).
- RLS (ADR 001) : `answer_ids` et `captured_at` n'ajoutent aucun besoin particulier.
