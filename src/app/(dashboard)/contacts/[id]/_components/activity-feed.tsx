"use client";

import { type ComponentType, useEffect, useState } from "react";

import Link from "next/link";

import {
  ArrowRightLeft,
  CalendarCheck,
  ChevronDown,
  CircleDot,
  History,
  Magnet,
  Mail,
  NotebookPen,
  Phone,
  ShoppingBag,
  StickyNote,
  Tag,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { listContactActivitiesAction } from "@/server/actions/contact-activities";
import type { ContactActivity, ContactActivityPage } from "@/server/services/contact-types";

import {
  type ActivityFamily,
  type ActivityView,
  describeActivity,
  formatFullDate,
  formatRelativeTime,
  formatTime,
  groupActivitiesByDay,
  isLongText,
  mergeActivities,
} from "./activity-helpers";
import { NoteComposer } from "./note-composer";
import { QuizActivityDetailsPanel } from "./quiz-activity-details";

type FamilyStyle = { icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; tone: string };

/** Icône et ton par famille : jetons du thème uniquement, pastille sobre (bord + fond de carte). */
const FAMILY_STYLES: Record<ActivityFamily, FamilyStyle> = {
  creation: { icon: UserPlus, tone: "text-primary" },
  stage: { icon: ArrowRightLeft, tone: "text-brand-terracotta" },
  tag: { icon: Tag, tone: "text-tag-ocre-dot" },
  note: { icon: StickyNote, tone: "text-foreground" },
  session: { icon: NotebookPen, tone: "text-primary" },
  email: { icon: Mail, tone: "text-tag-bleu-dot" },
  appointment: { icon: CalendarCheck, tone: "text-tag-menthe-dot" },
  purchase: { icon: ShoppingBag, tone: "text-tag-olive-dot" },
  // Famille « lead magnet » : même icône que l'entrée de navigation Lead magnets
  quiz: { icon: Magnet, tone: "text-tag-prune-dot" },
  call: { icon: Phone, tone: "text-tag-ardoise-dot" },
  unknown: { icon: CircleDot, tone: "text-muted-foreground" },
};

type ActivityFeedProps = {
  contactId: string;
  /** Première page chargée côté serveur ; null si ce chargement a échoué. */
  initialPage: ContactActivityPage | null;
  isReadOnly: boolean;
};

/**
 * Fil d'activité du contact : saisie de note, Activités groupées par jour, pagination par curseur.
 * Une nouvelle première page reçue du serveur (revalidation après un changement d'étape ou d'étiquette)
 * est fusionnée sans rechargement ; les pages déjà chargées sont conservées.
 */
export function ActivityFeed({ contactId, initialPage, isReadOnly }: ActivityFeedProps) {
  const [items, setItems] = useState<ContactActivity[]>(initialPage?.items ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(initialPage?.nextCursor ?? null);
  const [hasLoadFailed, setHasLoadFailed] = useState(initialPage === null);
  const [isLoading, setIsLoading] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  // Revalidation serveur : fusion de la nouvelle première page
  useEffect(() => {
    if (!initialPage) return;
    setItems((current) => mergeActivities(current, initialPage.items));
    setHasLoadFailed(false);
  }, [initialPage]);

  // Les dates relatives restent justes sans rechargement
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  async function loadMore() {
    if (isLoading || !nextCursor) return;
    setIsLoading(true);
    setMoreError(null);
    try {
      const result = await listContactActivitiesAction({ contactId, cursor: nextCursor });
      if (result.success) {
        setItems((current) => mergeActivities(current, result.data.items));
        setNextCursor(result.data.nextCursor);
      } else {
        setMoreError(result.error);
      }
    } catch {
      setMoreError("Impossible de charger la suite.");
    }
    setIsLoading(false);
  }

  async function reload() {
    setIsLoading(true);
    try {
      const result = await listContactActivitiesAction({ contactId });
      if (result.success) {
        setItems((current) => mergeActivities(current, result.data.items));
        setNextCursor((current) => (items.length === 0 ? result.data.nextCursor : current));
        setHasLoadFailed(false);
      } else {
        toast.error("Impossible de charger l'activité");
      }
    } catch {
      toast.error("Impossible de charger l'activité");
    }
    setIsLoading(false);
  }

  function handleNoteAdded(activity: ContactActivity) {
    setItems((current) => mergeActivities(current, [activity]));
    toast.success("Note ajoutée");
  }

  const groups = groupActivitiesByDay(items, now);

  return (
    <div className="space-y-6">
      {isReadOnly ? null : <NoteComposer contactId={contactId} onAdded={handleNoteAdded} />}

      {hasLoadFailed ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 px-4 py-4">
          <p className="text-sm">Impossible de charger le fil d'activité.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer"
            disabled={isLoading}
            onClick={() => void reload()}
          >
            {isLoading ? <Spinner /> : null}
            Réessayer
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex items-start gap-3 rounded-lg border border-dashed px-4 py-6">
          <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <div className="space-y-1 text-sm">
            <p className="font-medium">Aucune activité pour le moment</p>
            <p className="text-muted-foreground">
              Les changements d'étape, étiquettes et notes de ce contact apparaîtront ici, du plus récent au plus
              ancien.
              {isReadOnly ? "" : " Commencez par ajouter une note."}
            </p>
          </div>
        </div>
      ) : (
        <ol aria-label="Fil d'activité" className="space-y-7">
          {groups.map((group) => (
            <li key={group.key}>
              <h4
                className="mb-3 font-medium text-muted-foreground text-xs uppercase tracking-wide"
                suppressHydrationWarning
              >
                {group.label}
              </h4>
              <ol className="space-y-0">
                {group.items.map((activity, index) => (
                  <ActivityItem
                    key={activity.id}
                    activity={activity}
                    now={now}
                    isLast={index === group.items.length - 1}
                  />
                ))}
              </ol>
            </li>
          ))}
        </ol>
      )}

      {nextCursor && !hasLoadFailed ? (
        <div className="flex flex-col items-start gap-2">
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer"
            disabled={isLoading}
            onClick={() => void loadMore()}
          >
            {isLoading ? <Spinner /> : <ChevronDown />}
            Voir plus d'activités
          </Button>
          {moreError ? (
            <p role="alert" className="flex items-center gap-2 text-destructive text-sm">
              {moreError}
              <button
                type="button"
                className="cursor-pointer rounded-sm font-medium underline outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={() => void loadMore()}
              >
                Réessayer
              </button>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ActivityItem({ activity, now, isLast }: { activity: ContactActivity; now: Date; isLast: boolean }) {
  const view = describeActivity(activity);
  const { icon: Icon, tone } = FAMILY_STYLES[view.family];
  const date = new Date(activity.createdAt);

  return (
    <li className={cn("relative flex gap-3", isLast ? "pb-0" : "pb-5")}>
      {isLast ? null : <span aria-hidden className="absolute top-8 bottom-0 left-3.5 w-px bg-border" />}
      <span
        aria-hidden
        className={cn("relative z-10 flex size-7 shrink-0 items-center justify-center rounded-md border bg-card", tone)}
      >
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm leading-6">
            <ActivityTitle view={view} />
            {activity.authorName && view.family === "call" ? (
              <span className="text-muted-foreground"> · par {activity.authorName}</span>
            ) : null}
          </p>
          <time
            dateTime={activity.createdAt}
            title={formatFullDate(date)}
            suppressHydrationWarning
            className="shrink-0 pt-0.5 text-muted-foreground text-xs"
          >
            {formatRelativeTime(date, now)}
          </time>
        </div>
        {view.detail ? <p className="text-muted-foreground text-sm">{view.detail}</p> : null}
        {view.href ? (
          <Link
            href={view.href}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-sm text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
          >
            Voir la Séquence
          </Link>
        ) : null}
        {view.body ? <NoteBody text={view.body} /> : null}
        {view.quiz ? <QuizActivityDetailsPanel activityId={activity.id} details={view.quiz} /> : null}
        {view.family === "note" || view.family === "session" ? (
          <p className="mt-1.5 text-muted-foreground text-xs">
            {activity.authorName ? `Par ${activity.authorName} · ` : null}
            <span suppressHydrationWarning>{formatTime(date)}</span>
          </p>
        ) : null}
      </div>
    </li>
  );
}

function ActivityTitle({ view }: { view: ActivityView }) {
  if (view.family === "note" || view.family === "session") return <span className="font-medium">{view.prefix}</span>;
  if (view.values.length === 0) return <span className="font-medium">{view.prefix}</span>;
  return (
    <>
      <span className="text-muted-foreground">{view.prefix} </span>
      {view.values.map((value, index) => (
        <span key={`${value}-${index}`}>
          {index > 0 ? <span className="text-muted-foreground">{view.separator}</span> : null}
          <span className="font-medium">{value}</span>
        </span>
      ))}
    </>
  );
}

function NoteBody({ text }: { text: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isLong = isLongText(text);

  return (
    <div className="mt-1.5 rounded-lg bg-muted/60 px-3 py-2.5">
      <p className={cn("whitespace-pre-wrap break-words text-sm leading-6", isLong && !isExpanded && "line-clamp-6")}>
        {text}
      </p>
      {isLong ? (
        <button
          type="button"
          aria-expanded={isExpanded}
          className="mt-1 cursor-pointer rounded-sm font-medium text-primary text-xs underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => setIsExpanded((current) => !current)}
        >
          {isExpanded ? "Voir moins" : "Voir plus"}
        </button>
      ) : null}
    </div>
  );
}
