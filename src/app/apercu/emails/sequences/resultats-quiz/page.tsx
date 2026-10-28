import Link from "next/link";

import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";

import { MockButton } from "../../../_components/mock-button";
import { StatusBadge } from "../../../_components/status-badge";
import { EmailTabs } from "../../_components/email-tabs";
import { SequenceFlow } from "./_components/sequence-flow";

export const metadata: Metadata = { title: "Séquence : résultats du quiz" };

const RESULTS = [
  { label: "Entrées dans la séquence", value: "388" },
  { label: "Parcours terminé", value: "347" },
  { label: "Désinscrites en cours de route", value: "6" },
  { label: "Rendez-vous pris", value: "41" },
  { label: "Étiquette « Chaud » ajoutée", value: "63" },
] as const;

export default function Page() {
  return (
    <div className="space-y-8">
      <Link
        href="/apercu/emails/sequences"
        className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
      >
        <ArrowLeft className="size-4" strokeWidth={1.75} />
        Séquences
      </Link>
      <PageHeader
        title="Résultats du quiz"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status="Active" />
            <span>5 e-mails sur 7 jours, déclenchés par la fin du quiz Talent Impact.</span>
          </span>
        }
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : mettra la séquence en pause sans perdre les inscrits.">
              Mettre en pause
            </MockButton>
            <MockButton message="Aperçu : ouvrira l'éditeur de la séquence.">Modifier</MockButton>
          </>
        }
      />
      <EmailTabs />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Parcours" description="Du déclencheur à l'action finale, avec les chiffres de chaque e-mail">
          <SequenceFlow />
        </Panel>
        <Panel title="Résultat de la séquence" description="Depuis son lancement">
          <dl className="divide-y">
            {RESULTS.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 text-sm">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="font-heading font-semibold text-xl tabular-nums">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-muted-foreground text-sm">
            Chaque envoi crée une Activité sur la fiche du contact : vous retrouvez l'historique des e-mails reçus dans
            son fil.
          </p>
        </Panel>
      </div>
    </div>
  );
}
