import { z } from "zod";

import { type QuizContentV1, quizContentSchemaV1 } from "@/server/schemas/quiz-content-v1";

/**
 * Contenu d'un quiz (jsonb de `quizzes.content` et `quiz_versions.content`), ADR 004 §1 révisé par l'ADR 005 §1 et
 * spec Phase 2 §3 (révisée le 2026-11-29). `schemaVersion: 2` : profils définis avant les questions, points par
 * profil sur chaque réponse (0 à 10), listes facultatives du résultat, capture avant ou après le résultat.
 *
 * ÉCRITURE : v2 seulement (`quizContentSchema`). LECTURE : v1 ou v2 (`parseStoredQuizContent`), la v1 étant validée
 * par son schéma figé (`quiz-content-v1.ts`) puis convertie (`upgradeQuizContentV1`). Aucune réécriture SQL du jsonb.
 * Niveau « brouillon » permissif (champs vides admis, pour l'enregistrement automatique) ; les contrôles bloquants
 * de la publication sont dans `validateForPublish` (`src/lib/quiz-engine.ts`).
 */

export const QUIZ_MAX_QUESTIONS = 30;
export const QUIZ_MAX_ANSWERS = 8;
export const QUIZ_MAX_PROFILES = 8;
export const QUIZ_MAX_HEARD_FROM_OPTIONS = 10;
/** Points entiers 0..10 donnés par une réponse à un profil. */
export const QUIZ_MAX_POINTS = 10;
/** Points globaux d'une réponse (mode « par plage de score », ADR 006) : entiers 0..10, jamais négatifs. */
export const QUIZ_MAX_ANSWER_POINTS = 10;
/** Score maximal possible, et borne d'une plage de score : 30 questions × 10 points. */
export const QUIZ_MAX_SCORE = QUIZ_MAX_QUESTIONS * QUIZ_MAX_ANSWER_POINTS;
/** Forces, axes de progrès, recommandations : 5 éléments au plus chacune. */
export const QUIZ_MAX_RESULT_ITEMS = 5;
export const QUIZ_RESULT_ITEM_MAX_LENGTH = 200;
export const QUIZ_MAX_EXTRA_FIELDS = 5;
export const QUIZ_MAX_CHOICE_OPTIONS = 10;
/** Longueur maximale d'une réponse à un champ complémentaire de type texte. */
export const QUIZ_EXTRA_FIELD_VALUE_MAX_LENGTH = 300;
/** Borne de la Server Action d'enregistrement automatique (spec §3). */
export const QUIZ_CONTENT_MAX_BYTES = 128 * 1024;

/** Texte rogné, borné, sans caractère NUL (refusé par PostgreSQL dans un jsonb). */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes("\0"), "Caractère non autorisé");

const id = z.uuid("Identifiant invalide");

const uniqueBy =
  <T>(key: (item: T) => string) =>
  (items: T[]) =>
    new Set(items.map(key)).size === items.length;

/** Points d'une réponse : au plus un élément par profil ; un point à 0 est admis (sans effet). */
export const quizProfilePointsSchema = z
  .array(
    z.strictObject({
      profileId: id,
      points: z.number().int().min(0).max(QUIZ_MAX_POINTS),
    }),
  )
  .max(QUIZ_MAX_PROFILES)
  .refine(
    uniqueBy<{ profileId: string }>((entry) => entry.profileId),
    "Profil en double",
  );

/** Mode de calcul du profil : points par profil (historique) ou plage de score global (ADR 006). */
export const QUIZ_SCORING_MODES = ["profiles", "ranges"] as const;
export type QuizScoringMode = (typeof QUIZ_SCORING_MODES)[number];

export const quizScoringSchema = z.strictObject({
  mode: z.enum(QUIZ_SCORING_MODES),
  // Sans effet en mode "profiles" (ADR 006 §6)
  showScore: z.boolean().default(false),
});
export const DEFAULT_QUIZ_SCORING = { mode: "profiles", showScore: false } as const;

/** Plage de score d'un profil, bornes incluses. `min <= max` est un contrôle de publication (le brouillon est permissif). */
export const quizScoreRangeSchema = z.strictObject({
  min: z.number().int().min(0).max(QUIZ_MAX_SCORE),
  max: z.number().int().min(0).max(QUIZ_MAX_SCORE),
});

export const quizAnswerSchema = z.strictObject({
  id,
  text: text(200),
  // Jeu du mode « profiles » ; conservé tel quel quand le mode change (ADR 006 §2)
  profilePoints: quizProfilePointsSchema,
  // Jeu du mode « ranges » : points au score global
  points: z.number().int().min(0).max(QUIZ_MAX_ANSWER_POINTS).default(0),
});

export const quizQuestionSchema = z.strictObject({
  id,
  text: text(300),
  answers: z.array(quizAnswerSchema).max(QUIZ_MAX_ANSWERS),
});

const resultItems = z.array(text(QUIZ_RESULT_ITEM_MAX_LENGTH)).max(QUIZ_MAX_RESULT_ITEMS);

export const quizProfileSchema = z.strictObject({
  id,
  name: text(60),
  // La plus haute l'emporte en cas d'égalité de points
  priority: z.number().int().min(0).max(100).default(0),
  tagId: id.nullable(),
  // Mode « ranges » : plage de score du profil ; `null` tant qu'elle n'est pas saisie
  scoreRange: quizScoreRangeSchema.nullable().default(null),
  resultTitle: text(160),
  resultText: text(4000),
  // Facultatives, affichées sous le texte du résultat seulement si elles sont remplies
  strengths: resultItems,
  improvements: resultItems,
  recommendations: resultItems,
  ctaLabel: text(60),
  // http(s) vérifié à la publication
  ctaUrl: text(500),
});

export const quizHeardFromSchema = z.strictObject({
  enabled: z.boolean(),
  options: z.array(text(60).pipe(z.string().min(1))).max(QUIZ_MAX_HEARD_FROM_OPTIONS),
  allowOther: z.boolean(),
});

/** Moment de la capture. Une seule énumération : aucun état incohérent (« avant le résultat mais facultatif »). */
export const QUIZ_CAPTURE_MODES = ["before_result", "after_result_required", "after_result_optional"] as const;
export type QuizCaptureMode = (typeof QUIZ_CAPTURE_MODES)[number];

/** Prénom, nom, téléphone : masqué, facultatif ou obligatoire. L'e-mail n'est pas configurable (toujours demandé). */
export const QUIZ_FIELD_MODES = ["hidden", "optional", "required"] as const;
export type QuizFieldMode = (typeof QUIZ_FIELD_MODES)[number];

const extraFieldBase = { id, label: text(120), required: z.boolean() };

/** Champ complémentaire : texte court (300 caractères) ou liste de choix (2 à 10 choix, vérifiés à la publication). */
export const quizExtraFieldSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...extraFieldBase, type: z.literal("text") }),
  z.strictObject({
    ...extraFieldBase,
    type: z.literal("choice"),
    options: z.array(text(60)).max(QUIZ_MAX_CHOICE_OPTIONS),
  }),
]);

export const quizCaptureSchema = z.strictObject({
  mode: z.enum(QUIZ_CAPTURE_MODES),
  text: text(600),
  consentLabel: text(400),
  fields: z.strictObject({
    firstName: z.enum(QUIZ_FIELD_MODES),
    lastName: z.enum(QUIZ_FIELD_MODES),
    phone: z.enum(QUIZ_FIELD_MODES),
  }),
  extraFields: z
    .array(quizExtraFieldSchema)
    .max(QUIZ_MAX_EXTRA_FIELDS)
    .refine(
      uniqueBy<{ id: string }>((field) => field.id),
      "Champ en double",
    ),
  heardFrom: quizHeardFromSchema,
});

export const quizContentSchema = z.strictObject({
  schemaVersion: z.literal(2),
  // Absent d'un contenu enregistré avant l'ADR 006 : lu en mode "profiles"
  scoring: quizScoringSchema.default(DEFAULT_QUIZ_SCORING),
  introduction: text(2000),
  // Ordre du tableau = ordre de définition (les profils ne sont pas réordonnables)
  profiles: z.array(quizProfileSchema).max(QUIZ_MAX_PROFILES),
  questions: z.array(quizQuestionSchema).max(QUIZ_MAX_QUESTIONS),
  capture: quizCaptureSchema,
});

export type QuizScoring = z.output<typeof quizScoringSchema>;
export type QuizScoreRange = z.output<typeof quizScoreRangeSchema>;
export type QuizProfilePoints = z.output<typeof quizProfilePointsSchema>;
export type QuizAnswer = z.output<typeof quizAnswerSchema>;
export type QuizQuestion = z.output<typeof quizQuestionSchema>;
export type QuizProfile = z.output<typeof quizProfileSchema>;
export type QuizExtraField = z.output<typeof quizExtraFieldSchema>;
export type QuizCapture = z.output<typeof quizCaptureSchema>;
export type QuizContent = z.output<typeof quizContentSchema>;
export type QuizContentInput = z.input<typeof quizContentSchema>;

/** Libellé de consentement par défaut : neutre, sans promesse d'envoi du résultat par e-mail (PRD §2.8 point 4). */
export const DEFAULT_CONSENT_LABEL =
  "J'accepte de recevoir des conseils et des offres par e-mail. Je peux me désinscrire à tout moment.";
export const DEFAULT_CAPTURE_TEXT = "Laissez votre prénom et votre e-mail pour découvrir votre profil.";
export const DEFAULT_HEARD_FROM_OPTIONS = ["Instagram", "Facebook", "LinkedIn", "Bouche-à-oreille"] as const;
/** Champs de la capture par défaut (et après conversion d'une v1) : prénom facultatif, nom et téléphone masqués. */
export const DEFAULT_CAPTURE_FIELDS: QuizCapture["fields"] = {
  firstName: "optional",
  lastName: "hidden",
  phone: "hidden",
};

/** Contenu d'un nouveau brouillon (v2, capture avant le résultat : comportement historique). */
export function defaultQuizContent(): QuizContent {
  return {
    schemaVersion: 2,
    scoring: { ...DEFAULT_QUIZ_SCORING },
    introduction: "",
    profiles: [],
    questions: [],
    capture: {
      mode: "before_result",
      text: DEFAULT_CAPTURE_TEXT,
      consentLabel: DEFAULT_CONSENT_LABEL,
      fields: { ...DEFAULT_CAPTURE_FIELDS },
      extraFields: [],
      heardFrom: { enabled: false, options: [...DEFAULT_HEARD_FROM_OPTIONS], allowOther: true },
    },
  };
}

/**
 * Conversion v1 → v2 (pure, ADR 005 §1) : `profileId: p` → `[{ profileId: p, points: 1 }]`, `null` → `[]` ;
 * listes du résultat vides ; capture avant le résultat, prénom facultatif, nom et téléphone masqués, aucun champ
 * complémentaire. Équivalence : 1 point par réponse au profil rattaché = comptage majoritaire v1, même départage.
 */
export function upgradeQuizContentV1(content: QuizContentV1): QuizContent {
  return {
    schemaVersion: 2,
    scoring: { ...DEFAULT_QUIZ_SCORING },
    introduction: content.introduction,
    profiles: content.profiles.map((profile) => ({
      id: profile.id,
      name: profile.name,
      priority: profile.priority,
      tagId: profile.tagId,
      scoreRange: null,
      resultTitle: profile.resultTitle,
      resultText: profile.resultText,
      strengths: [],
      improvements: [],
      recommendations: [],
      ctaLabel: profile.ctaLabel,
      ctaUrl: profile.ctaUrl,
    })),
    questions: content.questions.map((question) => ({
      id: question.id,
      text: question.text,
      answers: question.answers.map((answer) => ({
        id: answer.id,
        text: answer.text,
        profilePoints: answer.profileId ? [{ profileId: answer.profileId, points: 1 }] : [],
        points: 0,
      })),
    })),
    capture: {
      mode: "before_result",
      text: content.capture.text,
      consentLabel: content.capture.consentLabel,
      fields: { ...DEFAULT_CAPTURE_FIELDS },
      extraFields: [],
      heardFrom: {
        enabled: content.capture.heardFrom.enabled,
        options: [...content.capture.heardFrom.options],
        allowOther: content.capture.heardFrom.allowOther,
      },
    },
  };
}

/**
 * Lecture d'un contenu stocké : v1 ou v2, toujours rendu en v2. Le résultat repasse par `quizContentSchema` : même
 * forme et même ordre de clés qu'un contenu v2 enregistré (la comparaison brouillon / version reste structurelle).
 */
export const storedQuizContentSchema = z
  .discriminatedUnion("schemaVersion", [quizContentSchemaV1, quizContentSchema])
  .transform((content, ctx): QuizContent => {
    const upgraded = quizContentSchema.safeParse(content.schemaVersion === 1 ? upgradeQuizContentV1(content) : content);
    if (upgraded.success) return upgraded.data;
    ctx.issues.push({ code: "custom", message: "Conversion du contenu impossible", input: content });
    return z.NEVER;
  });

/** Lecture défensive d'un contenu stocké (v1 ou v2) : `null` s'il ne respecte pas le contrat (jamais exécuté tel quel). */
export function parseStoredQuizContent(value: unknown): QuizContent | null {
  const parsed = storedQuizContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Taille approximative (octets UTF-8) d'une valeur sérialisée en JSON ; `Infinity` si non sérialisable. */
export function jsonByteLength(value: unknown): number {
  try {
    // `JSON.stringify(undefined)` renvoie undefined à l'exécution : `String` le ramène à une chaîne
    return Buffer.byteLength(String(JSON.stringify(value)), "utf8");
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Sérialisation canonique : clés d'objet triées, ordre des tableaux conservé (il a un sens : questions, réponses…). */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b, "en"));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Comparaison structurelle de deux contenus validés, indépendante de l'ordre des clés (jsonb, contenu converti depuis
 * une v1, objet construit à la main) : une v1 convertie sans modification est égale à sa version publiée.
 */
export function isSameQuizContent(a: QuizContent, b: QuizContent): boolean {
  return canonicalJson(a) === canonicalJson(b);
}
