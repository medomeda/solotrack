import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { QUIZ_PROFILES } from "@/mocks/lead-magnets";

import { BuilderFooter } from "../../../_components/builder-footer";
import { ColorDot } from "../../../_components/tag-pill";
import { QuizResultPreview } from "../_components/quiz-result-preview";
import { QuizShell } from "../_components/quiz-shell";

export const metadata: Metadata = { title: "Quiz : résultats" };

const RULES = ["Majorité de réponses A", "Majorité de réponses B", "Majorité de réponses C", "Majorité de réponses D"];

export default function Page() {
  return (
    <QuizShell>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel
          title="Les profils"
          description="Un résultat rédigé par profil ; la personne reçoit celui qui lui correspond"
        >
          <ul className="divide-y">
            {QUIZ_PROFILES.map((profile, index) => (
              <li
                key={profile.name}
                aria-current={index === 0 ? "true" : undefined}
                className={`flex items-center gap-3 py-3 first:pt-0 ${index === 0 ? "font-medium" : ""}`}
              >
                <ColorDot color={profile.color} />
                <span className="min-w-0 flex-1 text-sm">
                  {profile.name}
                  <span className="block font-normal text-muted-foreground text-xs">{RULES[index]}</span>
                </span>
                <span className="text-muted-foreground text-xs">{index === 0 ? "Affiché à droite" : "Modifier"}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel
          title="Le résultat vu par la personne"
          description="Principe 70 / 30 : l'essentiel est offert, le plan reste à l'accompagnement"
        >
          <QuizResultPreview />
        </Panel>
      </div>
      <BuilderFooter
        previous={{ href: "/apercu/lead-magnets/quiz", label: "Questions" }}
        next={{ href: "/apercu/lead-magnets/quiz/capture", label: "Capture" }}
      />
    </QuizShell>
  );
}
