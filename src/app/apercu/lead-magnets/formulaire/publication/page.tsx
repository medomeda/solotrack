import type { Metadata } from "next";

import { PUBLICATION } from "@/mocks/lead-magnets";

import { BuilderFooter } from "../../../_components/builder-footer";
import { PublicationView } from "../../../_components/publication-view";
import { FormShell } from "../_components/form-shell";

export const metadata: Metadata = { title: "Formulaire d'opt-in : publication" };

export default function Page() {
  return (
    <FormShell>
      <PublicationView {...PUBLICATION.formulaire} checks={PUBLICATION.formulaire.checks} />
      <BuilderFooter previous={{ href: "/apercu/lead-magnets/formulaire/apres-envoi", label: "Après l'envoi" }} />
    </FormShell>
  );
}
