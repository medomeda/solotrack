import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { QUIZ_STEP_LABELS } from "@/lib/quiz-builder";
import { QUIZ_BUILDER_STEPS } from "@/lib/quiz-engine";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { CreateQuizForm } from "./_components/create-quiz-form";

export const metadata: Metadata = { title: "Nouveau lead magnet" };

const OPT_IN_STEPS = ["Champs", "Après l'envoi", "Publication"] as const;

function StepList({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      {steps.map((step, index) => (
        <li key={step} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="flex size-5 items-center justify-center rounded-full border text-xs tabular-nums"
          >
            {index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");
  // Lecture seule : rien à créer ici
  if (!can(ctx.role, "write")) redirect("/lead-magnets");

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          href="/lead-magnets"
          className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Lead magnets
        </Link>
        <PageHeader
          title="Nouveau lead magnet"
          description="Choisissez un type. Chacun a son propre constructeur : vous le remplissez étape par étape, puis vous le publiez."
        />
      </div>

      <ul className="grid gap-x-8 gap-y-10 md:grid-cols-2">
        <li className="flex flex-col gap-4 border-foreground/20 border-t-2 pt-4">
          <div className="space-y-1">
            <h2 className="font-heading font-semibold text-2xl leading-8">Quiz</h2>
            <p className="text-sm leading-5">
              Quelques questions à choix unique ; chaque réponse oriente vers un profil. La répondante laisse son e-mail
              pour découvrir son résultat et arrive dans vos contacts avec l'Étiquette de son profil.
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-muted-foreground text-xs">Le constructeur en {QUIZ_BUILDER_STEPS.length} étapes</p>
            <StepList steps={QUIZ_BUILDER_STEPS.map((step) => QUIZ_STEP_LABELS[step])} />
          </div>
          <CreateQuizForm />
        </li>
        <li className="flex flex-col gap-4 border-t-2 border-dashed pt-4 text-muted-foreground">
          <div className="space-y-1">
            <h2 className="flex flex-wrap items-center gap-2 font-heading font-semibold text-2xl leading-8">
              Formulaire d'opt-in
              <span className="inline-flex h-[22px] items-center rounded-full border border-muted-foreground px-2 font-medium font-sans text-xs">
                bientôt
              </span>
            </h2>
            <p className="text-sm leading-5">
              Une capture rapide (quelques champs, sans profil), avec le même lien public et le même contrat d'écriture
              que le quiz.
            </p>
          </div>
          <StepList steps={OPT_IN_STEPS} />
          <p className="text-xs">Disponible après le quiz (épic 2.2).</p>
        </li>
      </ul>
    </div>
  );
}
