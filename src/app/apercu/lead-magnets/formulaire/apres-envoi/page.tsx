import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { FORM_AFTER_SUBMIT } from "@/mocks/lead-magnets";

import { BuilderFooter } from "../../../_components/builder-footer";
import { FormShell } from "../_components/form-shell";

export const metadata: Metadata = { title: "Formulaire d'opt-in : après l'envoi" };

export default function Page() {
  return (
    <FormShell>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-10">
          <Panel title="Ce que voit la personne" description="Juste après avoir envoyé le formulaire">
            <div className="space-y-3 text-sm">
              <p className="rounded-md border bg-card px-3 py-2 leading-6">{FORM_AFTER_SUBMIT.thanks}</p>
              <dl className="divide-y">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">Ensuite</dt>
                  <dd className="text-right">{FORM_AFTER_SUBMIT.redirect}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">Notification</dt>
                  <dd className="text-right">{FORM_AFTER_SUBMIT.notify}</dd>
                </div>
              </dl>
            </div>
          </Panel>
        </div>
        <Panel title="À l'envoi" description="Le contrat commun à tous les points d'entrée">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {FORM_AFTER_SUBMIT.effects.map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ol>
        </Panel>
      </div>
      <BuilderFooter
        previous={{ href: "/apercu/lead-magnets/formulaire", label: "Champs" }}
        next={{ href: "/apercu/lead-magnets/formulaire/publication", label: "Publication" }}
      />
    </FormShell>
  );
}
