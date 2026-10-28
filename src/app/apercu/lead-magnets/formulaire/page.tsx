import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FORM_FIELDS } from "@/mocks/lead-magnets";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { LeadMagnetTabs } from "../_components/lead-magnet-tabs";

export const metadata: Metadata = { title: "Formulaire" };

const EMBED = `<iframe src="https://blm.example/f/contact" title="Contact" width="100%" height="520"></iframe>`;

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Formulaire de contact du site"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status="Actif" />
            <span>Capture rapide, sans logique de scoring.</span>
          </span>
        }
        actions={<MockButton message="Aperçu : publiera les modifications du formulaire.">Publier</MockButton>}
      />
      <LeadMagnetTabs />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-10">
          <Panel title="Champs" description="L'adresse e-mail identifie le contact">
            <ul className="divide-y">
              {FORM_FIELDS.map((field) => (
                <li key={field.label} className="flex items-center gap-3 py-2.5 first:pt-0 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{field.label}</span>
                    <span className="text-muted-foreground text-xs">{field.type}</span>
                  </span>
                  {field.required ? <span className="text-muted-foreground text-xs">Obligatoire</span> : null}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="À l'envoi" description="Le contrat commun à tous les points d'entrée">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>Appel de POST /api/contacts : un contact par adresse e-mail, jamais de doublon.</li>
              <li>Origine « Formulaire de contact », étape « Nouveau ».</li>
              <li>Étiquette « Particulière » ou « Entreprise » selon la réponse au champ « Vous êtes ».</li>
              <li>Consentement enregistré avec sa date et sa source.</li>
            </ol>
          </Panel>
          <Panel title="Intégration" description="À coller dans la page du site">
            <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-xs leading-5">{EMBED}</pre>
          </Panel>
        </div>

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
    </div>
  );
}
