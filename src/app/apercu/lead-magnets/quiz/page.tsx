import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { QUIZ_FUNNEL, QUIZ_PROFILES } from "@/mocks/lead-magnets";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { StepBars } from "../../_components/step-bars";
import { TAG_CLASSES } from "../../_components/tag-colors";
import { ColorDot } from "../../_components/tag-pill";
import { LeadMagnetTabs } from "../_components/lead-magnet-tabs";
import { QuizBuilder } from "./_components/quiz-builder";
import { QuizResultPreview } from "./_components/quiz-result-preview";

export const metadata: Metadata = { title: "Quiz Talent Impact" };

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Quiz Talent Impact"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status="Actif" />
            <span>Écrit directement dans le CRM : il remplace le webhook n8n actuel.</span>
          </span>
        }
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : ouvrira le quiz tel que le voit une visiteuse.">
              Voir le quiz
            </MockButton>
            <MockButton message="Aperçu : publiera les modifications du quiz.">Publier les modifications</MockButton>
          </>
        }
      />
      <LeadMagnetTabs />

      <Panel
        title="Questions"
        description="4 questions, 2 minutes en moyenne. Choisissez une question pour la modifier."
      >
        <QuizBuilder />
      </Panel>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel
          title="Le résultat vu par la personne"
          description="Principe 70 / 30 : l'essentiel est offert, le plan reste à l'accompagnement"
        >
          <QuizResultPreview />
        </Panel>
        <div className="space-y-10">
          <Panel title="Du visiteur à la cliente" description="90 derniers jours">
            <StepBars steps={QUIZ_FUNNEL} />
          </Panel>
          <Panel title="Profils obtenus" description="Parmi les 1 288 quiz terminés">
            <ul className="space-y-3">
              {QUIZ_PROFILES.map((profile) => (
                <li key={profile.name} className="grid grid-cols-[8rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    <ColorDot color={profile.color} />
                    {profile.name}
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className={`block h-full rounded-full ${TAG_CLASSES[profile.color].dot}`}
                      style={{ width: `${profile.share}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums">{profile.share} %</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
