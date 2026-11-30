import { cache } from "react";

import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { BRAND_COLOR_CLASSES as BRAND_THEMES } from "@/lib/brand-colors";
import { getPublicQuiz } from "@/server/services/public-quiz";

import { BrandHeader } from "./_components/brand-header";
import { QuizRunner } from "./_components/quiz-runner";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

// Une seule lecture par requête, partagée entre les métadonnées et la page
const loadQuiz = cache((slug: string) => getPublicQuiz(slug));

const NO_INDEX: Metadata["robots"] = { index: false, follow: false };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const quiz = await loadQuiz(slug);
  if (!quiz) return { title: "Quiz indisponible", robots: NO_INDEX };
  return {
    title: quiz.brand.displayName ? `${quiz.title} · ${quiz.brand.displayName}` : quiz.title,
    description: quiz.introduction.slice(0, 160) || undefined,
    robots: NO_INDEX,
    referrer: "strict-origin-when-cross-origin",
  };
}

/**
 * Page publique d'un quiz (spec Phase 2 §7) : sans session, sans navigation de l'application.
 * Brouillon, dépublié, archivé ou adresse inconnue : même page « Ce quiz n'est pas disponible » (404), aucun contenu.
 */
export default async function PublicQuizPage({ params }: PageProps) {
  const { slug } = await params;
  const quiz = await loadQuiz(slug);
  if (!quiz) notFound();

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <BrandHeader brand={quiz.brand} theme={BRAND_THEMES[quiz.brand.color]} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <QuizRunner
          slug={quiz.slug}
          brandColor={quiz.brand.color}
          initialContent={{
            versionId: quiz.versionId,
            title: quiz.title,
            showScore: quiz.showScore,
            introduction: quiz.introduction,
            questions: quiz.questions,
            capture: quiz.capture,
          }}
        />
      </main>
    </div>
  );
}
