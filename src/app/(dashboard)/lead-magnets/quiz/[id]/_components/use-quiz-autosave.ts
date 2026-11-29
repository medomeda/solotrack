"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SaveOutcome = { ok: true; savedAt: Date } | { ok: false; message: string };

export type SaveState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: Date }
  | { kind: "error"; message: string };

/** Délai après la dernière frappe avant d'enregistrer (design system §6.4 : 800 ms). */
export const AUTOSAVE_DELAY_MS = 800;

/** État interne mutable (jamais rendu) : brouillon modifié, enregistrement en cours, minuteur. */
type Queue = {
  isDirty: boolean;
  running: Promise<SaveOutcome> | null;
  timer: ReturnType<typeof setTimeout> | null;
};

/**
 * Enregistrement automatique « dernier écrit gagne » (spec Phase 2 §10 point 6) :
 * - `schedule()` marque le brouillon modifié et relance le minuteur ;
 * - les enregistrements sont **sérialisés** : jamais deux appels en parallèle, et l'état le plus récent est toujours
 *   envoyé en dernier (une modification faite pendant un enregistrement en déclenche un nouveau) ;
 * - `flush()` enregistre tout de suite (avant de publier) et se résout quand plus rien n'est en attente, avec le
 *   résultat du dernier enregistrement (`null` s'il n'y avait rien à enregistrer).
 * `save` lit l'état courant au moment de l'appel (il est relu à chaque rendu).
 */
export function useQuizAutosave(save: () => Promise<SaveOutcome>, enabled: boolean) {
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const saveRef = useRef(save);
  const queue = useRef<Queue>({ isDirty: false, running: null, timer: null });

  useEffect(() => {
    saveRef.current = save;
  });

  const runOnce = useCallback(async (): Promise<SaveOutcome> => {
    const current = queue.current;
    current.isDirty = false;
    setState({ kind: "saving" });
    const outcome = await saveRef.current();
    if (current.isDirty) setState({ kind: "pending" });
    else setState(outcome.ok ? { kind: "saved", at: outcome.savedAt } : { kind: "error", message: outcome.message });
    return outcome;
  }, []);

  const flush = useCallback(async (): Promise<SaveOutcome | null> => {
    const current = queue.current;
    if (current.timer !== null) {
      clearTimeout(current.timer);
      current.timer = null;
    }
    let last: SaveOutcome | null = null;
    for (;;) {
      const running = current.running;
      if (running !== null) {
        last = await running;
        continue;
      }
      if (!current.isDirty) return last;
      const task = runOnce();
      current.running = task;
      try {
        last = await task;
      } finally {
        current.running = null;
      }
    }
  }, [runOnce]);

  const schedule = useCallback(() => {
    if (!enabled) return;
    const current = queue.current;
    current.isDirty = true;
    setState((previous) => (previous.kind === "saving" ? previous : { kind: "pending" }));
    if (current.timer !== null) clearTimeout(current.timer);
    current.timer = setTimeout(() => {
      current.timer = null;
      void flush();
    }, AUTOSAVE_DELAY_MS);
  }, [enabled, flush]);

  const retry = useCallback(() => {
    queue.current.isDirty = true;
    void flush();
  }, [flush]);

  // Quitter la page avec un enregistrement en attente : le navigateur demande confirmation
  useEffect(() => {
    const current = queue.current;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (current.isDirty || current.running !== null) event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (current.timer !== null) clearTimeout(current.timer);
    };
  }, []);

  return { state, schedule, flush, retry };
}
