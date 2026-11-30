# ADR 006 — Quiz : second mode de calcul « par plage de score »

**Statut** : Acceptée (validée par l'utilisateur le 2026-11-30 : « ok pour tout » sur les 3 points ; aucune migration de base)
**Date** : 2026-11-30
**Complète** : ADR 004 (module Quiz) et ADR 005 (profils, points, capture ; acceptée). **Revient sur une décision de l'ADR 005** :
l'ADR 005 (§Contexte, point 1, décision de l'utilisateur du 2026-11-29) écartait le mode « plages ». L'utilisateur y
revient **explicitement le 2026-11-30** : le coach choisit, pour chaque quiz, entre « points par profil » (livré) et
« par plage de score ». Le reste de l'ADR 005 est inchangé (capture avant / après le résultat, `answer_ids` figés,
Étiquette du profil, Activité `quiz_completed`, versions v1 lues en v2).
**Référence non normative** : Leadora (`scoring.service.ts` : `scoringMode`, `QuizOption.points`, `QuizProfile.scoreRange`,
`pickProfile`, `quizMaxScore`, `rangeCoverage`, `validateForPublish` ; `ranges-editor.tsx`, `profiles-step.tsx`,
`results-step.tsx`, `quiz-runner.tsx`), lu sans modification.

## Contexte

Les points par profil conviennent aux quiz de typologie (« quelle Bâtisseuse êtes-vous ? »). Un quiz d'évaluation
(« votre niveau de maturité », « votre score de préparation ») se modélise mieux ainsi : chaque réponse rapporte des
points à un **score global**, et le profil est celui dont la **plage de score** contient le total (0-12 : Débutante,
13-24 : Intermédiaire, 25-36 : Avancée). Le coach doit pouvoir choisir le mode par quiz, et, en mode plages, montrer
facultativement le score à la répondante.

Contraintes héritées (inchangées) : contenu jsonb validé par Zod ; versions publiées immuables ; calcul **serveur**
uniquement, le navigateur n'envoie que des identifiants de réponses ; participation anonyme ; un seul chemin d'écriture
vers le CRM ; choix unique seulement.

## Décision

### 1. Forme du contenu : `schemaVersion` reste 2, champs avec défaut (aucune v3)

Trois ajouts, tous **avec valeur par défaut** (`src/server/schemas/quiz-content.ts`) :

```ts
export const QUIZ_SCORING_MODES = ["profiles", "ranges"] as const;
export const QUIZ_MAX_ANSWER_POINTS = 10;                               // points globaux d'une réponse : entiers 0..10
export const QUIZ_MAX_SCORE = QUIZ_MAX_QUESTIONS * QUIZ_MAX_ANSWER_POINTS; // 300 : borne d'une plage

export const quizScoringSchema = z.strictObject({
  mode: z.enum(QUIZ_SCORING_MODES),
  showScore: z.boolean().default(false),        // sans effet en mode "profiles" (voir §6)
});
export const DEFAULT_QUIZ_SCORING = { mode: "profiles", showScore: false } as const;

export const quizScoreRangeSchema = z.strictObject({                    // bornes incluses, entiers
  min: z.number().int().min(0).max(QUIZ_MAX_SCORE),
  max: z.number().int().min(0).max(QUIZ_MAX_SCORE),                     // min <= max : contrôle de publication, pas du brouillon
});

// quizAnswerSchema : + points: z.number().int().min(0).max(QUIZ_MAX_ANSWER_POINTS).default(0)
// quizProfileSchema : + scoreRange: quizScoreRangeSchema.nullable().default(null)
// quizContentSchema : + scoring: quizScoringSchema.default(DEFAULT_QUIZ_SCORING)
```

- **Pourquoi pas de `schemaVersion: 3`** : rien ne change de sens dans l'existant ; on n'ajoute que des champs dont
  l'absence a une lecture évidente (mode `profiles`, 0 point, aucune plage). Une v3 imposerait un troisième schéma figé,
  une conversion v2 → v3, et ferait relire à chaque fois toutes les versions publiées. Les valeurs par défaut de Zod
  suffisent : `parseStoredQuizContent` rend toujours un contenu complet. `upgradeQuizContentV1` renseigne les trois champs
  (valeurs par défaut) pour satisfaire le type ; les v1 restent lues comme avant.
- **Aucune réécriture SQL** : un contenu v2 existant (brouillon ou version publiée) sans ces champs est lu en mode
  `profiles`, `showScore: false`, `points: 0`, `scoreRange: null`, et se comporte **exactement** comme avant (test de
  non-régression sur une version v2 réelle). Les versions publiées restent immuables en base.
- **Comparaison brouillon / version** (`isSameQuizContent`) : toujours sur les contenus **parsés** des deux côtés ; un brouillon
  v2 relu sans `scoring` et la version publiée identique sont égaux : aucune version fantôme à la republication.
- **Écriture** : le brouillon écrit toujours les trois champs (les valeurs par défaut sont matérialisées au premier
  enregistrement automatique).
- **Retour arrière du code** : l'ancien code (schéma `strictObject`) refuserait un brouillon réenregistré avec `scoring`
  (même en mode `profiles`). Même nature que la conséquence de l'ADR 005 ; acceptable tant que le quiz n'est pas en
  production (recette en attente). La base n'a aucun besoin de retour arrière (aucune migration).

### 2. Coexistence des deux jeux de données : rien n'est jamais perdu

`profilePoints` (par réponse), `answer.points`, `profile.scoreRange` et `scoring.showScore` **vivent toujours côte à côte**
dans le contenu. Seul `scoring.mode` dit lequel est lu :

- changer de mode **ne supprime, ne copie et ne convertit rien** ; revenir au mode précédent retrouve la saisie intacte ;
- le moteur, les contrôles, le potentiel, l'aperçu et l'Activité ne lisent **que** le jeu du mode actif ;
- l'interface affiche seulement le jeu du mode actif, et le message de bascule le dit (« vos points par profil sont
  conservés ») ;
- supprimer un profil retire ses entrées de `profilePoints` (inchangé) et, en emportant le profil, sa `scoreRange` ;
  la duplication copie tout (§9).

Les versions publiées contiennent donc aussi le jeu inactif : inoffensif (jamais envoyé au navigateur, jamais lu) et
sans coût notable (≤ 30 × 8 entiers de plus).

### 3. Bornes

- **Points d'une réponse** : entiers **0 à 10, négatifs refusés** (Leadora : −100 à 100). Justification : (a) même
  échelle que les points par profil, donc même curseur dans l'éditeur ; (b) avec des points ≥ 0 le score est
  croissant avec les bonnes réponses et l'éditeur de plages reste une barre simple ; (c) des négatifs rendent le
  minimum possible négatif, or les plages sont saisies en entiers ≥ 0 (Leadora lui-même ne vérifie la couverture que de
  0 au maximum : ses scores négatifs ne sont pas couverts) ; (d) 10 × 10 questions = 100 : la lecture « sur 100 » reste
  possible. Un coach qui veut un malus donne moins de points aux autres réponses de la question.
- **Score maximum** : somme, sur les questions, du plus grand `points` de leurs réponses ; ≤ 30 × 10 = **300**
  (`QUIZ_MAX_SCORE`, borne d'une plage). **Score minimum** : somme des plus petits `points` par question (une question
  sans réponse compte 0).
- **Couverture** : exigée sur l'intervalle **atteignable** `[scoreMin, scoreMax]`, non sur `[0, scoreMax]` (Leadora) : si
  chaque réponse rapporte au moins 2 points, forcer une plage sur les scores 0 et 1, impossibles à obtenir, serait absurde.
  Tout entier de cet intervalle doit mener à un profil (certains entiers de l'intervalle peuvent être inatteignables ;
  les exiger est inoffensif et évite un calcul combinatoire).

### 4. Moteur (`src/lib/quiz-engine.ts`, fonctions pures)

- `quizScoreBounds(content)` → `{ min, max }` (§3).
- `computeResult(content, answerIds)` : mêmes validations (une réponse par question, identifiants connus, pas de doublon).
  Renvoie en plus `totalScore: number | null` et `maxScore: number | null` : **`null` en mode `profiles`**, somme des
  `points` des réponses choisies et `quizScoreBounds(...).max` en mode `ranges`. `scores` (points par profil) est
  toujours calculé comme avant (utile en cas de retour au mode `profiles`, sans effet en mode `ranges`).
- Choix du profil, selon `content.scoring.mode` :
  - `profiles` : `pickProfile(profiles, scores)` inchangé (plus haut total, priorité, ordre de définition) ;
  - `ranges` : `pickProfileByRange(profiles, totalScore)` : profils dont `scoreRange` est non nul et contient le total
    (`min <= total <= max`) ; **départage par priorité la plus haute, puis plus petit index** (ordre de définition) ;
    aucun profil ne correspond (impossible dans une version publiée, la couverture étant contrôlée) →
    `{ ok: false, error: "NO_PROFILE" }` (fail secure : 400, aucune écriture), jamais de profil par défaut deviné.
- `rangeCoverage(content)` → `{ min, max, gaps: [from, to][], overlaps: [from, to][], missing: profileId[],
  invalid: profileId[], unreachable: profileId[] }` : parcourt les entiers de `[scoreMin, scoreMax]` (≤ 301 itérations),
  utilisé par l'éditeur de plages **et** par `validateForPublish` (une seule source de vérité). `unreachable` : profil
  dont aucune valeur de plage ne lui revient (hors de l'intervalle atteignable, ou entièrement recouverte par un profil
  prioritaire).
- `autoDistributeRanges(profileIds, min, max)` (dans `quiz-builder.ts`, interface) : découpe `[min, max]` en autant de
  plages contiguës et sans chevauchement que de profils, dans l'ordre de définition (reste réparti sur les premières).
- `profilePotential` : inchangé, **appelé seulement en mode `profiles`**.

### 5. Contrôles avant publication (spec §5)

En mode `ranges`, **ne s'appliquent pas** : `ANSWER_WITHOUT_POINTS` (une réponse à 0 point est légitime : c'est la plus
basse), `ANSWER_UNKNOWN_PROFILE` et `PROFILE_UNREACHABLE` (ils portent sur `profilePoints`, jeu inactif). Inversement, en
mode `profiles`, aucun contrôle de plage. Tous les autres contrôles (titre, profils nommés, questions, réponses,
résultats, capture) sont **communs aux deux modes**.

Nouveaux codes (mode `ranges` seulement), **bloquants** :

| Étape | Code | Condition |
|---|---|---|
| `questions` | `SCORE_ALL_ZERO` | score maximum = 0 (aucune réponse ne rapporte de point : le quiz ne distingue personne) |
| `resultats` | `RANGE_MISSING` | un profil n'a pas de plage (`scoreRange` nul) ; rattaché au profil (`profileId`) |
| `resultats` | `RANGE_INVALID` | `min > max` ; rattaché au profil |
| `resultats` | `RANGE_GAP` | des scores de `[scoreMin, scoreMax]` ne mènent à aucun profil ; **un problème par trou contigu**, message « Les scores 12 à 15 ne mènent à aucun profil (les scores possibles vont de 5 à 40) » |

Les plages manquantes ou invalides sont exclues du calcul des trous (le coach corrige d'abord celles-ci).

**Non bloquants** (affichés dans l'éditeur de plages et rappelés à l'étape Publication, jamais dans `PublishIssue`) :
- **Chevauchement** (un score couvert par plusieurs profils) : le départage par priorité est **défini et déterministe**,
  et un recouvrement peut être voulu (borne partagée). Proposition : avertissement, pas blocage. Message : « Les scores
  20 à 22 sont couverts par plusieurs profils ; c'est le profil de priorité la plus haute qui l'emporte. » ;
- **Plage jamais obtenue** (`unreachable`).

### 6. Affichage du score (`showScore`)

- `showScore` n'a d'effet qu'en mode `ranges` (case « Afficher le score à la répondante », étape Résultats ; masquée en
  mode `profiles`). Écart voulu avec Leadora, qui l'autorise aussi en mode profils au prix d'un second champ de points
  par réponse : ici, en mode `profiles`, il n'existe pas de score global qui ait un sens. Si l'utilisateur le souhaite
  plus tard, le contrat le permet sans changement de forme (`answer.points` existe déjà).
- Page de résultat : `QuizResultView` gagne `score: { total: number; max: number } | null`, non nul **seulement si**
  `mode === "ranges" && showScore`. Affichage « Votre score : 24 / 40 » **avec le titre et le texte**, donc visible même en
  capture obligatoire après le résultat (le score fait partie des 70 % offerts ; il n'est pas verrouillé).
  `buildResultView(profile, { isLocked, score })`.
- Sécurité inchangée : `answer.points`, `scoreRange` et les profils ne figurent **jamais** dans `toPublicContent` ; seul le
  total calculé par le serveur est envoyé, et seulement si le coach l'a choisi. (Quelqu'un qui rejouerait le quiz de
  nombreuses fois pourrait déduire les points par réponse du total affiché : c'est le choix du coach de l'afficher ;
  limitation de débit et délai minimal inchangés.)
- Le score est **recalculé** à la capture différée à partir de `answer_ids` + version (comme `scores`) : le résultat
  renvoyé après la capture est identique à celui du résultat initial.

### 7. Activité `quiz_completed`, statistiques

- `metadata` : trois nouveaux champs `scoringMode` (`"profiles"` | `"ranges"`), `totalScore` et `maxScore` (nombres en
  mode `ranges`, `null` en mode `profiles`). En mode `ranges`, `profileScores` est `[]` (jeu inactif, rien d'inventé).
  **Anciennes Activités inchangées** : sans `scoringMode`, la lecture défensive (`activity-helpers.ts`) les traite comme
  `profiles`. Le libellé reste « Quiz complété : <quiz> — profil <X> » ; le détail dépliable affiche « Score : 24 / 40 »
  en mode `ranges` à la place des points par profil.
- **Statistiques** : aucun changement. La répartition par profil lit `profile_id`, renseigné dans les deux modes ; les
  indicateurs (visites, démarrages, terminés, capturés, taux) ne dépendent pas du mode. Un score moyen n'est **pas** ajouté
  (hors périmètre) ; il resterait calculable plus tard à partir de `answer_ids` + version, sans nouvelle colonne.

### 8. Interface (guide, non normatif ; détail : tâches du backlog)

- Étape **Profils** : choix du mode de calcul (deux cartes radio expliquées : « Points par profil » / « Par plage de
  score ») ; en mode `ranges`, le potentiel par profil est remplacé par un rappel « Score possible : de X à Y points ».
- Étape **Questions** : en mode `profiles`, éditeur de points par profil (inchangé) ; en mode `ranges`, **un seul champ**
  « Points au score global » (0 à 10) par réponse ; rappel du score possible.
- Étape **Résultats** : en mode `ranges`, bloc « Plages de score » en tête (barre `[scoreMin, scoreMax]` à segments,
  champs min / max par profil, bouton « Répartir automatiquement », trous et chevauchements signalés) puis case
  « Afficher le score à la répondante » ; les pages de résultat par profil sont inchangées.
- **Aperçu** : même moteur (`computeResult`) ; il montre le score si `showScore` est actif.
- Vocabulaire : « mode de calcul », « score », « plage de score » (à ajouter à `docs/PRD.md` §7 sur demande de l'utilisateur ;
  le PRD central n'est pas modifié ici).

### 9. Duplication

`cloneQuizContentWithNewIds` copie `scoring`, `answer.points` et `profile.scoreRange` (copie **par valeur** de l'objet
plage, pas de partage de référence). Aucun identifiant à remapper dans ces champs (les plages sont attachées au profil,
dont l'identifiant est renouvelé). Le jeu inactif est copié lui aussi.

## Migration de base : aucune

Tout vit dans le jsonb `content` de `quizzes` et `quiz_versions`, sans CHECK sur son contenu. `quiz_submissions` n'a pas
besoin de colonne de score (recalculable depuis `answer_ids` et la version). Aucun fichier de `src/db/` modifié, aucune
migration générée ni appliquée, pas de `/migrate-db`. RLS (ADR 001) : sans effet.

## Alternatives écartées

- **`schemaVersion: 3`** : voir §1.
- **Remplacer les `profilePoints` par `points` à la bascule** (une seule donnée) : détruirait la saisie du coach ; contredit
  « rien n'est perdu ».
- **Points négatifs (−100 à 100, Leadora)** : voir §3.
- **Chevauchement bloquant** : le départage par priorité est déjà la règle du produit pour les égalités ; bloquer
  interdirait une borne partagée sans protéger de rien. Les trous, eux, bloquent : un score sans profil laisserait une
  répondante sans résultat.
- **Couverture de `[0, max]`** (Leadora) : exige des plages sur des scores impossibles.
- **Verrouiller le score derrière la capture obligatoire** : ni sensible ni lié à une liste ; l'afficher est le choix du coach.
- **Colonne `total_score` sur la participation** : sans besoin actuel ; recalculable.

## Conséquences

- Moteur, contrôles, aperçu, page publique, fiche et duplication gagnent un second chemin, testé séparément ; le chemin
  `profiles` doit rester **identique à l'octet près** (tests de non-régression existants rejoués).
- Le contenu grossit un peu (champs du jeu inactif) ; plus d'états à tester : bascule de mode, retour au mode d'origine.
- Un quiz en mode `ranges` ne produit pas de « points par profil » : la fiche affiche le score à la place.
- `docs/PRD.md` : « Aucune autre donnée (ni score, ni points) » (PRD de phase §2.3 D) devient « sauf score si le coach le
  choisit » (PRD de phase révisé).

## Points à valider

1. **Chevauchement des plages** : avertissement non bloquant (recommandé) ou bloquant.
2. **Bornes** : points de réponse 0 à 10, sans négatifs, couverture exigée sur le score atteignable (recommandé) ou
   −100..100 comme Leadora, couverture de 0 au maximum.
3. **Affichage du score** : réservé au mode plages (recommandé) ou aussi en mode points par profil (second jeu de points
   par réponse affiché, comme Leadora).
