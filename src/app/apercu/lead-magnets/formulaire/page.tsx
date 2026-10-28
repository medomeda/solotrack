import { GripVertical, Plus } from "lucide-react";
import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FORM_FIELDS } from "@/mocks/lead-magnets";

import { BuilderFooter } from "../../_components/builder-footer";
import { MockButton } from "../../_components/mock-button";
import { FormShell } from "./_components/form-shell";

export const metadata: Metadata = { title: "Formulaire d'opt-in : champs" };

export default function Page() {
  return (
    <FormShell>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Champs" description="Glissez pour réordonner. L'adresse e-mail identifie le contact">
          <ul className="divide-y">
            {FORM_FIELDS.map((field) => (
              <li key={field.label} className="flex items-center gap-3 py-2.5 first:pt-0 text-sm">
                <GripVertical className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{field.label}</span>
                  <span className="text-muted-foreground text-xs">{field.type}</span>
                </span>
                {field.required ? <span className="text-muted-foreground text-xs">Obligatoire</span> : null}
              </li>
            ))}
          </ul>
          <MockButton variant="ghost" size="sm" message="Aperçu : ajoutera un champ (texte, choix, case à cocher…).">
            <Plus className="size-4" strokeWidth={1.75} />
            Ajouter un champ
          </MockButton>
        </Panel>

        <Panel title="Aperçu" description="Tel que le voit la personne sur le site">
          <form className="space-y-4 rounded-lg border p-5" aria-label="Aperçu du formulaire">
            {FORM_FIELDS.map((field) => (
              <div key={field.label} className="space-y-1.5">
                <Label htmlFor={`preview-${field.label}`}>
                  {field.label}
                  {field.required ? <span className="text-destructive"> *</span> : null}
                </Label>
                <Input
                  id={`preview-${field.label}`}
                  readOnly
                  placeholder={field.type.startsWith("Choix") ? "Choisir…" : ""}
                />
              </div>
            ))}
            <div className="flex items-start gap-2">
              <Checkbox id="preview-consent" className="mt-0.5" />
              <Label htmlFor="preview-consent" className="font-normal text-sm leading-5">
                J'accepte de recevoir des e-mails de BLM Consulting. Je peux me désinscrire à tout moment.
              </Label>
            </div>
            <MockButton type="button" className="w-full" message="Aperçu : le formulaire réel créera le contact.">
              Envoyer
            </MockButton>
          </form>
        </Panel>
      </div>
      <BuilderFooter next={{ href: "/apercu/lead-magnets/formulaire/apres-envoi", label: "Après l'envoi" }} />
    </FormShell>
  );
}
