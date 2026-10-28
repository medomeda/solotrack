import { Check, Play } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { LEARNER_SPACE } from "@/mocks/courses";

import { BrowserFrame } from "../../_components/browser-frame";
import { MockButton } from "../../_components/mock-button";
import { CourseTabs } from "../_components/course-tabs";
import { SectionSwitch } from "../_components/section-switch";

export const metadata: Metadata = { title: "Espace apprenant" };

export default function Page() {
  return (
    <div className="space-y-8">
      <SectionSwitch />
      <PageHeader
        title="Espace apprenant"
        description="Ce que voit un élève après son achat : où reprendre, où il en est, ce qui l'attend."
      />
      <CourseTabs />

      <BrowserFrame url="formation.blm-consulting.test/mon-espace">
        <div className="mx-auto max-w-3xl space-y-8">
          <div className="space-y-1">
            <p className="text-muted-foreground text-sm">{LEARNER_SPACE.formation}</p>
            <h2 className="font-heading font-semibold text-3xl leading-9">Bonjour {LEARNER_SPACE.name}</h2>
          </div>

          <div className="grid gap-6 rounded-lg bg-primary p-6 text-primary-foreground sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="space-y-1">
              <p className="text-primary-foreground/80 text-sm">Reprendre où vous en étiez</p>
              <p className="font-heading font-semibold text-xl leading-7">{LEARNER_SPACE.next.lesson}</p>
              <p className="text-primary-foreground/80 text-sm">
                {LEARNER_SPACE.next.module} · {LEARNER_SPACE.next.duration}
              </p>
            </div>
            <MockButton variant="secondary" message="Aperçu : ouvrira la leçon dans le lecteur.">
              <Play className="size-4" strokeWidth={1.75} />
              Continuer
            </MockButton>
          </div>

          <div className="space-y-2">
            <p className="flex items-baseline justify-between text-sm">
              <span className="font-medium">Votre progression</span>
              <span className="tabular-nums">{LEARNER_SPACE.progress} %</span>
            </p>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={LEARNER_SPACE.progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progression dans la formation"
            >
              <span className="block h-full rounded-full bg-primary" style={{ width: `${LEARNER_SPACE.progress}%` }} />
            </div>
          </div>

          <ol className="divide-y border-y">
            {LEARNER_SPACE.modules.map((module) => {
              const isDone = module.done === module.total;
              return (
                <li key={module.title} className="flex items-center gap-3 py-3 text-sm">
                  <span
                    aria-hidden
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border ${isDone ? "border-primary bg-primary text-primary-foreground" : "text-transparent"}`}
                  >
                    <Check className="size-3.5" strokeWidth={2.5} />
                  </span>
                  <span className={isDone ? "flex-1 text-muted-foreground" : "flex-1 font-medium"}>{module.title}</span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {module.done} sur {module.total} leçons
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </BrowserFrame>
    </div>
  );
}
