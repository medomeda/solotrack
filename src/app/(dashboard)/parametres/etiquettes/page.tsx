import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = {
  title: "Étiquettes",
};

export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader title="Étiquettes" description="Cet écran sera construit par l'épic 1.4 (gestion des Étiquettes)." />
    </div>
  );
}
