import type { Metadata } from "next";

import { FORMATION_PUBLICATION } from "@/mocks/courses";

import { BuilderFooter } from "../../../_components/builder-footer";
import { PublicationView } from "../../../_components/publication-view";
import { FormationShell } from "../_components/formation-shell";

export const metadata: Metadata = { title: "Formation : publication" };

export default function Page() {
  return (
    <FormationShell>
      <PublicationView {...FORMATION_PUBLICATION} checks={FORMATION_PUBLICATION.checks} />
      <BuilderFooter previous={{ href: "/apercu/formations/constructeur/prix", label: "Prix et accès" }} />
    </FormationShell>
  );
}
