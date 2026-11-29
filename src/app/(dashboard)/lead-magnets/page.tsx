import Link from "next/link";
import { redirect } from "next/navigation";

import { Magnet, Plus, SearchX } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import type { QuizListFilter } from "@/server/schemas/quizzes";
import { can } from "@/server/services/permissions";
import { listQuizzes, type QuizListItem } from "@/server/services/quizzes";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { parseQuizFilter, QUIZ_FILTERS, quizFilterHref } from "./_components/quiz-list-helpers";
import { QuizzesTable } from "./_components/quizzes-table";

export const metadata: Metadata = { title: "Lead magnets" };

const DESCRIPTION =
  "Les points d'entrée de votre base : chaque lead magnet publié par un lien public écrit dans la même fiche contact.";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const filter = parseQuizFilter((await searchParams).statut);
  const quizzes = await listQuizzes(ctx, filter);
  const canWrite = can(ctx.role, "write");
  const canAdmin = can(ctx.role, "delete");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lead magnets"
        description={DESCRIPTION}
        actions={
          canWrite ? (
            <Button asChild className="cursor-pointer">
              <Link href="/lead-magnets/nouveau">
                <Plus />
                Nouveau
              </Link>
            </Button>
          ) : null
        }
      />

      <nav aria-label="Filtrer par statut" className="flex gap-1 overflow-x-auto border-b">
        {QUIZ_FILTERS.map((item) => {
          const isActive = item.value === filter;
          return (
            <Link
              key={item.value}
              href={quizFilterHref(item.value)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "-mb-px shrink-0 cursor-pointer border-b-2 px-3 py-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <QuizListContent quizzes={quizzes} filter={filter} canWrite={canWrite} canAdmin={canAdmin} />

      <p className="text-muted-foreground text-sm">
        Webinaire et challenge sont encore à l'état de maquette :{" "}
        <Link href="/apercu/lead-magnets" className="cursor-pointer text-primary underline-offset-4 hover:underline">
          voir l'aperçu
        </Link>
        .
      </p>
    </div>
  );
}

function QuizListContent({
  quizzes,
  filter,
  canWrite,
  canAdmin,
}: {
  quizzes: QuizListItem[];
  filter: QuizListFilter;
  canWrite: boolean;
  canAdmin: boolean;
}) {
  if (quizzes.length > 0) return <QuizzesTable quizzes={quizzes} canWrite={canWrite} canAdmin={canAdmin} />;
  if (filter !== "active") {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchX />
          </EmptyMedia>
          <EmptyTitle>Aucun quiz avec ce statut</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline" className="cursor-pointer">
            <Link href="/lead-magnets">Voir les quiz en cours</Link>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Magnet />
        </EmptyMedia>
        <EmptyTitle>Aucun lead magnet pour le moment</EmptyTitle>
        <EmptyDescription>
          Créez un quiz : vos répondantes arrivent dans vos contacts avec l'Étiquette de leur profil.
        </EmptyDescription>
      </EmptyHeader>
      {canWrite ? (
        <EmptyContent>
          <Button asChild className="cursor-pointer">
            <Link href="/lead-magnets/nouveau">Créer un lead magnet</Link>
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
