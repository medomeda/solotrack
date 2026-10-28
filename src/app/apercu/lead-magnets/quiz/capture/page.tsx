import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { QUIZ_CAPTURE } from "@/mocks/lead-magnets";

import { BuilderFooter } from "../../../_components/builder-footer";
import { MockButton } from "../../../_components/mock-button";
import { QuizShell } from "../_components/quiz-shell";

export const metadata: Metadata = { title: "Quiz : capture" };

const POSITIONS = [
  {
    label: "Avant le résultat",
    detail: "La personne laisse son e-mail pour découvrir son profil. Recommandé : c'est ce qui capte le plus.",
  },
  { label: "Après le résultat", detail: "Le résultat s'affiche d'abord ; l'e-mail sert à recevoir le détail." },
  { label: "Sans e-mail", detail: "Aucun contact n'est créé : à réserver aux tests." },
] as const;

export default function Page() {
  return (
    <QuizShell>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-10">
          <Panel
            title="Quand demander l'e-mail"
            description="Le moment qui fait passer la personne de visiteuse à contact"
          >
            <ul className="space-y-2">
              {POSITIONS.map((position) => {
                const isSelected = position.label === QUIZ_CAPTURE.position;
                return (
                  <li
                    key={position.label}
                    aria-current={isSelected ? "true" : undefined}
                    className={cn("rounded-md border px-4 py-3 text-sm", isSelected && "border-primary bg-accent")}
                  >
                    <span className="block font-medium">{position.label}</span>
                    <span className="block text-muted-foreground">{position.detail}</span>
                  </li>
                );
              })}
            </ul>
          </Panel>
          <Panel title="À la validation" description="Le contrat commun à tous les points d'entrée">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              {QUIZ_CAPTURE.effects.map((effect) => (
                <li key={effect}>{effect}</li>
              ))}
            </ol>
          </Panel>
        </div>

        <Panel title="Aperçu" description="L'étape de capture, telle que la voit la personne">
          <form className="space-y-4 rounded-lg border p-5" aria-label="Aperçu de l'étape de capture">
            <p className="font-heading font-semibold text-xl leading-7">Votre résultat est prêt</p>
            <p className="text-muted-foreground text-sm">Dites-nous où l'envoyer pour le découvrir.</p>
            {QUIZ_CAPTURE.fields.map((field) => (
              <div key={field} className="space-y-1.5">
                <Label htmlFor={`capture-${field}`}>{field}</Label>
                <Input id={`capture-${field}`} readOnly />
              </div>
            ))}
            <div className="flex items-start gap-2">
              <Checkbox id="capture-consent" className="mt-0.5" />
              <Label htmlFor="capture-consent" className="font-normal text-sm leading-5">
                {QUIZ_CAPTURE.consent}
              </Label>
            </div>
            <MockButton
              type="button"
              className="w-full"
              message="Aperçu : le quiz réel créera le contact puis affichera le résultat."
            >
              Découvrir mon profil
            </MockButton>
          </form>
        </Panel>
      </div>
      <BuilderFooter
        previous={{ href: "/apercu/lead-magnets/quiz/resultats", label: "Résultats" }}
        next={{ href: "/apercu/lead-magnets/quiz/publication", label: "Publication" }}
      />
    </QuizShell>
  );
}
