import type { Metadata } from "next";

import { Panel } from "@/components/panel";

import { BuilderFooter } from "../../_components/builder-footer";
import { QuizBuilder } from "./_components/quiz-builder";
import { QuizShell } from "./_components/quiz-shell";

export const metadata: Metadata = { title: "Quiz : questions" };

export default function Page() {
  return (
    <QuizShell>
      <Panel
        title="Questions"
        description="4 questions, 2 minutes en moyenne. Choisissez une question pour la modifier ; chaque réponse oriente vers un profil."
      >
        <QuizBuilder />
      </Panel>
      <BuilderFooter next={{ href: "/apercu/lead-magnets/quiz/resultats", label: "Résultats" }} />
    </QuizShell>
  );
}
