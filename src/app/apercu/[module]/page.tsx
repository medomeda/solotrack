import Link from "next/link";
import { notFound } from "next/navigation";

import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

import { MOCK_MODULES, moduleBySlug } from "@/mocks/modules";

import { PageHeader } from "../_components/page-header";
import { Panel } from "../_components/panel";

type Params = { module: string };

export function generateStaticParams(): Params[] {
  return MOCK_MODULES.map((item) => ({ module: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { module } = await params;
  return { title: moduleBySlug(module)?.title ?? "Module" };
}

/** Page d'attente d'un module : le « quoi » de la roadmap, en attendant sa maquette détaillée. */
export default async function Page({ params }: { params: Promise<Params> }) {
  const { module } = await params;
  const item = moduleBySlug(module);
  if (!item) notFound();

  return (
    <div className="space-y-8">
      <Link
        href="/apercu"
        className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
      >
        <ArrowLeft className="size-4" strokeWidth={1.75} />
        Tableau de bord
      </Link>
      <PageHeader title={item.title} description={`Phase ${item.phase}. ${item.summary}`} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Ce que le module apportera" description="Les épics prévus dans la feuille de route">
          <ol className="divide-y">
            {item.epics.map((epic, index) => (
              <li key={epic.name} className="flex gap-3 py-3 first:pt-0">
                <span className="w-8 shrink-0 text-muted-foreground text-sm tabular-nums">
                  {item.phase}.{index + 1}
                </span>
                <p className="min-w-0">
                  <span className="block font-medium text-sm">{epic.name}</span>
                  <span className="text-muted-foreground text-sm">{epic.goal}</span>
                </p>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Lien avec le contact">
          <p className="text-sm leading-6">{item.feeds}</p>
          <p className="mt-4 text-muted-foreground text-sm">
            La maquette détaillée de ce module arrive dans une prochaine vague de l'aperçu.
          </p>
        </Panel>
      </div>
    </div>
  );
}
