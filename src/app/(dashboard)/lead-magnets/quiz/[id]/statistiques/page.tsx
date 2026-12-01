import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ChartNoAxesColumn } from "lucide-react";
import type { Metadata } from "next";
import { z } from "zod";

import { KpiStrip } from "@/components/kpi-strip";
import { QuizBuilderHeader } from "@/components/lead-magnets/quiz-builder-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { QUIZ_STEP_LABELS } from "@/lib/quiz-builder";
import { QUIZ_BUILDER_STEPS } from "@/lib/quiz-engine";
import { getQuizStats } from "@/server/services/quiz-stats";
import { getQuiz } from "@/server/services/quizzes";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { FunnelChart } from "./_components/funnel-chart";
import { ShareBars } from "./_components/share-bars";
import {
  buildFunnel,
  describeStatsPeriod,
  describeTrafficRow,
  formatCount,
  formatRate,
  isStatsEmpty,
} from "./_components/stats-helpers";

export const metadata: Metadata = { title: "Statistiques du quiz" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const quiz = await getQuiz(ctx, id);
  if (!quiz) notFound();

  const result = await getQuizStats(ctx, { quizId: quiz.id });
  // Erreur de lecture : l'écran d'erreur de la section propose de réessayer
  if (!result.success) throw new Error("Statistiques indisponibles");
  const stats = result.data;
  const builderHref = `/lead-magnets/quiz/${quiz.id}`;

  return (
    <div className="space-y-8">
      <QuizBuilderHeader
        quizId={quiz.id}
        title={quiz.title}
        displayStatus={quiz.displayStatus}
        hasUnpublishedChanges={quiz.hasUnpublishedChanges}
        isStatsActive
        steps={QUIZ_BUILDER_STEPS.map((key) => ({
          key,
          label: QUIZ_STEP_LABELS[key],
          isActive: false,
          href: `${builderHref}?etape=${key}`,
        }))}
      />

      {isStatsEmpty(stats) ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ChartNoAxesColumn />
            </EmptyMedia>
            <EmptyTitle>Aucun passage pour le moment</EmptyTitle>
            <EmptyDescription>
              {quiz.displayStatus === "published"
                ? "Les statistiques apparaîtront dès la première visite du lien public. Partagez-le depuis l'étape Publication."
                : "Publiez le quiz puis partagez son lien : visites, démarrages, quiz terminés et contacts capturés s'afficheront ici."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline" className="cursor-pointer">
              <Link href={`${builderHref}?etape=publication`}>Aller à la publication</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{describeStatsPeriod(stats.period.from)}</p>
          <KpiStrip
            columns={3}
            items={[
              { label: "Visites", value: formatCount(stats.visits), detail: "une par session de navigation" },
              { label: "Démarrages", value: formatCount(stats.starts), detail: "première question répondue" },
              { label: "Quiz terminés", value: formatCount(stats.completions), detail: "résultat affiché" },
              { label: "Taux de complétion", value: formatRate(stats.completionRate), detail: "terminés / démarrages" },
              { label: "Contacts capturés", value: formatCount(stats.captures), detail: "e-mail laissé" },
              { label: "Taux de capture", value: formatRate(stats.captureRate), detail: "capturés / terminés" },
            ]}
          />
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
            <Panel title="Du visiteur au contact capturé" description="Part conservée d'une étape à l'autre">
              <FunnelChart steps={buildFunnel(stats)} />
            </Panel>
            <Panel title="Profils obtenus" description={`Parmi les ${formatCount(stats.completions)} quiz terminés`}>
              {stats.byProfile.length === 0 ? (
                <p className="text-muted-foreground text-sm">Aucun quiz terminé pour le moment.</p>
              ) : (
                <ShareBars
                  label="Quiz terminés par profil"
                  rows={stats.byProfile.map((row) => ({
                    key: row.profileId,
                    label: row.name,
                    value: row.count,
                    detail: formatRate(row.share),
                  }))}
                />
              )}
            </Panel>
            <Panel
              title="Origine du trafic"
              description="Canal d'arrivée : lien tracké (UTM), à défaut site d'origine, à défaut « Lien direct »"
            >
              {stats.traffic.length === 0 ? (
                <p className="text-muted-foreground text-sm">Aucune visite pour le moment.</p>
              ) : (
                <ShareBars
                  label="Visites par origine"
                  rows={stats.traffic.map((row) => ({
                    key: row.channel,
                    label: row.label,
                    value: row.visits,
                    detail: describeTrafficRow(row),
                  }))}
                />
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
