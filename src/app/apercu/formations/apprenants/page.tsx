import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { LEARNERS } from "@/mocks/courses";

import { MockButton } from "../../_components/mock-button";
import { CourseTabs } from "../_components/course-tabs";
import { SectionSwitch } from "../_components/section-switch";

export const metadata: Metadata = { title: "Apprenants" };

export default function Page() {
  return (
    <div className="space-y-8">
      <SectionSwitch />
      <PageHeader
        title="Apprenants"
        description="Chaque élève est un contact : sa progression et ses achats sont aussi visibles sur sa fiche."
      />
      <CourseTabs />

      <Panel title="Progression" description="Sous 30 %, un message d'encouragement est proposé">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Élève</th>
                <th className="pb-2 font-medium">Formation</th>
                <th className="pb-2 font-medium">Progression</th>
                <th className="pb-2 font-medium">Dernière activité</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {LEARNERS.map((learner) => (
                <tr key={learner.name} className="h-14">
                  <td className="pr-4">
                    <span className="block font-medium">{learner.name}</span>
                    <span className="block text-muted-foreground text-xs">{learner.access}</span>
                  </td>
                  <td className="pr-4">{learner.formation}</td>
                  <td className="pr-4">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-1.5 w-28 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-valuenow={learner.progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Progression de ${learner.name}`}
                      >
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${learner.progress}%` }}
                        />
                      </span>
                      <span className="tabular-nums">{learner.progress} %</span>
                    </span>
                  </td>
                  <td className="text-muted-foreground">{learner.lastActivity}</td>
                  <td className="text-right">
                    {learner.progress < 30 ? (
                      <MockButton
                        variant="outline"
                        size="sm"
                        message={`Aperçu : enverra un message d'encouragement à ${learner.name}.`}
                      >
                        Relancer
                      </MockButton>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
