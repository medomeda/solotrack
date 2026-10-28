import { FileText, GripVertical, HelpCircle, Paperclip, Play, Plus } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";
import { COURSE_MODULES, COURSE_TITLE, type LessonKind, SELECTED_LESSON } from "@/mocks/courses";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { CourseTabs } from "../_components/course-tabs";

export const metadata: Metadata = { title: "Constructeur de formation" };

const LESSON_ICONS: Record<LessonKind, typeof Play> = { Vidéo: Play, Texte: FileText, Quiz: HelpCircle };

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title={`Constructeur : ${COURSE_TITLE}`}
        description="Modules et leçons à glisser dans l'ordre voulu. Vidéo, texte et quiz se mélangent librement."
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : ouvrira l'espace apprenant tel qu'un élève le voit.">
              Voir comme un élève
            </MockButton>
            <MockButton message="Aperçu : publiera les changements.">Publier</MockButton>
          </>
        }
      />
      <CourseTabs />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Plan de la formation" description="6 modules, 34 leçons">
          <ol className="space-y-5">
            {COURSE_MODULES.map((module) => (
              <li key={module.title} className="space-y-1">
                <p className="flex items-center justify-between gap-2 font-medium text-sm">
                  <span className="flex items-center gap-1.5">
                    <GripVertical className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                    {module.title}
                  </span>
                  <span className="font-normal text-muted-foreground text-xs">{module.lessonCount} leçons</span>
                </p>
                {module.lessons.length > 0 ? (
                  <ul className="ml-2 border-l">
                    {module.lessons.map((lesson) => {
                      const Icon = LESSON_ICONS[lesson.kind];
                      const isSelected = lesson.title === SELECTED_LESSON.title;
                      return (
                        <li
                          key={lesson.title}
                          className={cn(
                            "-ml-px flex items-center gap-2 border-l-2 px-3 py-1.5 text-sm",
                            isSelected
                              ? "border-l-primary bg-accent font-medium"
                              : "border-l-transparent text-muted-foreground",
                          )}
                        >
                          <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                          <span className="min-w-0 flex-1">{lesson.title}</span>
                          <span className="shrink-0 text-xs tabular-nums">{lesson.duration}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
          <MockButton variant="ghost" size="sm" message="Aperçu : ajoutera un module.">
            <Plus className="size-4" strokeWidth={1.75} />
            Ajouter un module
          </MockButton>
        </Panel>

        <div className="space-y-8">
          <Panel title="Leçon sélectionnée" description={SELECTED_LESSON.module}>
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-heading font-semibold text-2xl leading-8">{SELECTED_LESSON.title}</h2>
                <StatusBadge status="Publié" />
              </div>
              <div
                role="img"
                aria-label="Aperçu de la vidéo de la leçon"
                className="flex aspect-video items-center justify-center rounded-lg bg-primary text-primary-foreground"
              >
                <span className="flex size-14 items-center justify-center rounded-full bg-primary-foreground/15">
                  <Play className="size-6" strokeWidth={1.75} aria-hidden />
                </span>
              </div>
              <p className="text-muted-foreground text-xs">Vidéo · {SELECTED_LESSON.duration}</p>
              <div className="space-y-1.5">
                <p className="font-medium text-sm">Description</p>
                <p className="rounded-md border bg-card px-3 py-2 text-sm leading-6">{SELECTED_LESSON.description}</p>
              </div>
              <div className="space-y-1.5">
                <p className="font-medium text-sm">Ressources à télécharger</p>
                <ul className="divide-y rounded-md border bg-card">
                  {SELECTED_LESSON.resources.map((resource) => (
                    <li key={resource.name} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <Paperclip className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                      <span className="flex-1">{resource.name}</span>
                      <span className="text-muted-foreground text-xs">{resource.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
