"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateContactNotesAction } from "@/server/actions/contacts";

const AUTOSAVE_DELAY_MS = 800;
const MAX_NOTES_LENGTH = 10_000;

type SaveStatus = "idle" | "saving" | "saved" | "error";

type ContactNotesProps = { contactId: string; initialNotes: string | null; isReadOnly: boolean };

/**
 * Notes libres à sauvegarde automatique : 800 ms après la dernière frappe et à la perte de focus.
 * Une seule sauvegarde à la fois ; si l'utilisateur continue de taper pendant l'envoi, une nouvelle sauvegarde suit
 * avec le texte le plus récent. Le texte saisi n'est jamais remplacé par une réponse du serveur.
 */
export function ContactNotes({ contactId, initialNotes, isReadOnly }: ContactNotesProps) {
  const [value, setValue] = useState(initialNotes ?? "");
  const [status, setStatus] = useState<SaveStatus>("idle");
  const latestRef = useRef(initialNotes ?? "");
  const savedRef = useRef(initialNotes ?? "");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSavingRef = useRef<boolean>(false);

  const flush = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    // Une sauvegarde est en cours : sa boucle enverra le texte le plus récent à sa fin
    if (isSavingRef.current) return;

    while (latestRef.current !== savedRef.current) {
      const toSend = latestRef.current;
      isSavingRef.current = true;
      setStatus("saving");
      let isSuccess = false;
      try {
        const result = await updateContactNotesAction({ id: contactId, notes: toSend });
        isSuccess = result.success;
      } catch {
        isSuccess = false;
      }
      isSavingRef.current = false;
      if (!isSuccess) {
        setStatus("error");
        return;
      }
      savedRef.current = toSend;
    }
    setStatus("saved");
  }, [contactId]);

  // Envoi du texte en attente si l'utilisateur quitte la fiche, et avertissement à la fermeture de l'onglet
  useEffect(() => {
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (latestRef.current !== savedRef.current) event.preventDefault();
    }
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      void flush();
    };
  }, [flush]);

  function handleChange(next: string) {
    setValue(next);
    latestRef.current = next;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="contact-notes" className="sr-only">
        Notes libres
      </Label>
      <Textarea
        id="contact-notes"
        value={value}
        readOnly={isReadOnly}
        maxLength={MAX_NOTES_LENGTH}
        rows={5}
        placeholder={isReadOnly ? "Aucune note" : "Écrivez vos notes ici, elles sont enregistrées automatiquement."}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={() => void flush()}
      />
      {isReadOnly ? null : (
        <div className="flex min-h-7 items-center gap-2 text-sm">
          <p
            role="status"
            aria-live="polite"
            className={status === "error" ? "text-destructive" : "text-muted-foreground"}
          >
            {status === "saving" ? "Enregistrement…" : null}
            {status === "saved" ? "Enregistré" : null}
            {status === "error" ? "Échec de l'enregistrement" : null}
          </p>
          {status === "error" ? (
            <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => void flush()}>
              Réessayer
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
