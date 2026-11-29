import { notFound, redirect } from "next/navigation";

import type { Metadata } from "next";
import { z } from "zod";

import { requestOrigin } from "@/app/(dashboard)/lead-magnets/_components/request-origin";
import { parseBuilderStep } from "@/lib/quiz-builder";
import { getBrandProfile } from "@/server/services/brand-profile";
import { can } from "@/server/services/permissions";
import { getQuiz } from "@/server/services/quizzes";
import { listTagsWithCount } from "@/server/services/tags";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { QuizBuilder } from "./_components/quiz-builder";

export const metadata: Metadata = { title: "Constructeur de quiz" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  // Quiz d'un autre workspace : même réponse qu'un quiz inexistant
  const quiz = await getQuiz(ctx, id);
  if (!quiz) notFound();

  const [tags, brand, origin] = await Promise.all([listTagsWithCount(ctx), getBrandProfile(ctx), requestOrigin()]);

  return (
    <QuizBuilder
      // Remonté quand le statut change côté serveur (restauration) : l'état local repart des données fraîches
      key={quiz.status}
      quiz={quiz}
      tags={tags.map((tag) => ({ id: tag.id, name: tag.name, color: tag.color }))}
      brand={{ displayName: brand.displayName, color: brand.color, logoUrl: brand.logoUrl }}
      origin={origin}
      initialStep={parseBuilderStep((await searchParams).etape)}
      canWrite={can(ctx.role, "write")}
      canAdmin={can(ctx.role, "delete")}
    />
  );
}
