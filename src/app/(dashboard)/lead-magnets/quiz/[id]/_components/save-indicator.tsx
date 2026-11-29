"use client";

import { Check, CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatSavedAt } from "@/lib/quiz-builder";

import type { SaveState } from "./use-quiz-autosave";

/** État de l'enregistrement automatique, annoncé poliment aux lecteurs d'écran. */
export function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  return (
    <p aria-live="polite" className="flex min-h-7 items-center gap-1.5 text-muted-foreground text-sm">
      {state.kind === "pending" ? <span>Modifications en attente…</span> : null}
      {state.kind === "saving" ? (
        <>
          <Spinner aria-hidden className="size-3.5" />
          <span>Enregistrement…</span>
        </>
      ) : null}
      {state.kind === "saved" ? (
        <>
          <Check className="size-4 text-success" strokeWidth={1.75} aria-hidden />
          <span className="tabular-nums">{formatSavedAt(state.at)}</span>
        </>
      ) : null}
      {state.kind === "error" ? (
        <>
          <CircleAlert className="size-4 text-destructive" strokeWidth={1.75} aria-hidden />
          <span className="text-destructive">Échec de l'enregistrement : {state.message}</span>
          <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={onRetry}>
            Réessayer
          </Button>
        </>
      ) : null}
      {state.kind === "idle" ? <span>Enregistrement automatique</span> : null}
    </p>
  );
}
