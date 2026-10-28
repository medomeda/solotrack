import type { Metadata } from "next";

import { PUBLICATION } from "@/mocks/lead-magnets";

import { BuilderFooter } from "../../../_components/builder-footer";
import { PublicationView } from "../../../_components/publication-view";
import { QuizShell } from "../_components/quiz-shell";

export const metadata: Metadata = { title: "Quiz : publication" };

export default function Page() {
  return (
    <QuizShell>
      <PublicationView {...PUBLICATION.quiz} checks={PUBLICATION.quiz.checks} />
      <BuilderFooter previous={{ href: "/apercu/lead-magnets/quiz/capture", label: "Capture" }} />
    </QuizShell>
  );
}
