import Link from "next/link";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { SEQUENCES } from "@/mocks/emails";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { EmailTabs } from "../_components/email-tabs";

export const metadata: Metadata = { title: "Séquences" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Séquences"
        description="Une séquence est une suite d'e-mails qui part toute seule quand un événement se produit sur la fiche d'un contact."
        actions={
          <MockButton message="Aperçu : ouvrira l'éditeur d'une nouvelle séquence.">Nouvelle séquence</MockButton>
        }
      />
      <EmailTabs />

      <Panel title="Toutes les séquences">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Séquence</th>
                <th className="pb-2 font-medium">Déclencheur</th>
                <th className="pb-2 text-right font-medium">E-mails</th>
                <th className="pb-2 text-right font-medium">Inscrits</th>
                <th className="pb-2 text-right font-medium">Ouvertures</th>
                <th className="pb-2 text-right font-medium">Clics</th>
                <th className="pb-2 pl-6 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {SEQUENCES.map((sequence) => (
                <tr key={sequence.id} className="h-14">
                  <td className="pr-4 font-medium">
                    {sequence.id === "resultats-quiz" ? (
                      <Link href="/apercu/emails/sequences/resultats-quiz" className="cursor-pointer hover:underline">
                        {sequence.name}
                      </Link>
                    ) : (
                      sequence.name
                    )}
                  </td>
                  <td className="pr-4 text-muted-foreground">{sequence.trigger}</td>
                  <td className="text-right tabular-nums">{sequence.steps}</td>
                  <td className="text-right tabular-nums">{numberFormat.format(sequence.enrolled)}</td>
                  <td className="text-right tabular-nums">{sequence.openRate} %</td>
                  <td className="text-right tabular-nums">{sequence.clickRate} %</td>
                  <td className="pl-6">
                    <StatusBadge status={sequence.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-muted-foreground text-xs">
          Dans cette maquette, seul le parcours « Résultats du quiz » est détaillé.
        </p>
      </Panel>
    </div>
  );
}
