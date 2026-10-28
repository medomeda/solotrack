import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { QUIZ_FUNNEL, QUIZ_PROFILES } from "@/mocks/lead-magnets";

import { StepBars } from "../../../_components/step-bars";
import { TAG_CLASSES } from "../../../_components/tag-colors";
import { ColorDot } from "../../../_components/tag-pill";
import { QuizShell } from "../_components/quiz-shell";

export const metadata: Metadata = { title: "Quiz : statistiques" };

export default function Page() {
  return (
    <QuizShell>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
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
    </QuizShell>
  );
}
