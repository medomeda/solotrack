// Fixtures des tests du module Quiz : contenu publiable, quiz publié prêt à recevoir des participations.
import { and, eq, sql } from "drizzle-orm";

import { quizSubmissions } from "@/db/schema";
import { db } from "@/lib/db";
import { defaultQuizContent, type QuizContent } from "@/server/schemas/quiz-content";
import { createQuiz, publishQuiz, updateQuizDraft } from "@/server/services/quizzes";
import type { TestWorkspace } from "@/test/helpers";
import { uniqueSuffix } from "@/test/helpers";

import { randomUUID } from "node:crypto";

export type QuizFixture = {
  content: QuizContent;
  /** Profils dans l'ordre de définition : A (priorité 0), B (priorité 5). */
  profileA: string;
  profileB: string;
  /** Pour chaque question (2), l'identifiant de la réponse menant à A puis à B. */
  answers: { a: string; b: string }[];
};

/** Contenu publiable : 2 questions × 2 réponses, 2 profils rattachés à deux Étiquettes du workspace. */
export function publishableContent(tagIds: string[]): QuizFixture {
  const profileA = randomUUID();
  const profileB = randomUUID();
  const answers = [0, 1].map(() => ({ a: randomUUID(), b: randomUUID() }));
  const content: QuizContent = {
    ...defaultQuizContent(),
    introduction: "Découvrez votre talent.",
    questions: answers.map((pair, index) => ({
      id: randomUUID(),
      text: `Question ${index + 1}`,
      answers: [
        { id: pair.a, text: `Réponse A${index + 1}`, profileId: profileA },
        { id: pair.b, text: `Réponse B${index + 1}`, profileId: profileB },
      ],
    })),
    profiles: [
      {
        id: profileA,
        name: "Bâtisseuse",
        priority: 0,
        resultTitle: "Vous êtes Bâtisseuse",
        resultText: "Texte A",
        tagId: tagIds[0] ?? null,
        ctaLabel: "Prendre rendez-vous",
        ctaUrl: "https://example.com/rdv",
      },
      {
        id: profileB,
        name: "Visionnaire",
        priority: 5,
        resultTitle: "Vous êtes Visionnaire",
        resultText: "Texte B",
        tagId: tagIds[1] ?? null,
        ctaLabel: "",
        ctaUrl: "",
      },
    ],
  };
  return { content, profileA, profileB, answers };
}

/** Crée, remplit et publie un quiz ; renvoie son identifiant, son adresse et sa fixture. */
export async function createPublishedQuiz(
  ws: TestWorkspace,
  title = `Talent ${uniqueSuffix()}`,
): Promise<{ quizId: string; slug: string; fixture: QuizFixture }> {
  const created = await createQuiz(ws.ctx(), { title });
  if (!created.success) throw new Error("Quiz de test non créé");
  const fixture = publishableContent(ws.tagIds);
  const saved = await updateQuizDraft(ws.ctx(), { quizId: created.data.id, content: fixture.content });
  if (!saved.success) throw new Error("Quiz de test non enregistré");
  const published = await publishQuiz(ws.ctx(), created.data.id);
  if (!published.success || published.data.status !== "published") throw new Error("Quiz de test non publié");
  return { quizId: created.data.id, slug: created.data.slug, fixture };
}

export function newSessionId(): string {
  return `s_${randomUUID().replaceAll("-", "")}`;
}

/**
 * Recule le démarrage d'une participation (contourne le délai minimal anti-robot).
 * Calculé avec l'horloge de la base, comme le contrôle du service : l'horloge du conteneur peut dériver de celle de Node.
 */
export async function ageSubmission(quizId: string, sessionId: string, seconds = 60): Promise<void> {
  await db
    .update(quizSubmissions)
    .set({ startedAt: sql`now() - make_interval(secs => ${seconds})` })
    .where(and(eq(quizSubmissions.quizId, quizId), eq(quizSubmissions.sessionId, sessionId)));
}
