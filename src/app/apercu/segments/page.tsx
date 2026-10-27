import type { Metadata } from "next";

import { MOCK_SEGMENTS } from "@/mocks/segments";

import { MockButton } from "../_components/mock-button";
import { PageHeader } from "../_components/page-header";
import { SegmentExplorer } from "./_components/segment-explorer";

export const metadata: Metadata = { title: "Segments" };

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Segments"
        description="Un segment est un filtre enregistré sur votre base. Il se met à jour tout seul et alimente les séquences et les campagnes des phases suivantes."
        actions={<MockButton message="Aperçu : ouvrira l'éditeur d'un nouveau segment.">Nouveau segment</MockButton>}
      />
      <SegmentExplorer segments={MOCK_SEGMENTS} />
    </div>
  );
}
