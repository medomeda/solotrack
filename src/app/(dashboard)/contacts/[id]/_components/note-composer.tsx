"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { addContactNoteAction } from "@/server/actions/contact-activities";
import { MAX_NOTE_LENGTH } from "@/server/schemas/contact-activities";
import type { ContactActivity } from "@/server/services/contact-types";

type NoteComposerProps = { contactId: string; onAdded: (activity: ContactActivity) => void };

/** Saisie d'une note datée sur le fil : Ctrl/Cmd + Entrée envoie, le texte est conservé en cas d'échec. */
export function NoteComposer({ contactId, onAdded }: NoteComposerProps) {
  const [value, setValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isEmpty = value.trim() === "";
  const remaining = MAX_NOTE_LENGTH - value.length;

  async function send() {
    if (isSending || isEmpty) return;
    setIsSending(true);
    setError(null);
    try {
      const result = await addContactNoteAction({ contactId, content: value });
      if (result.success) {
        setValue("");
        onAdded(result.data);
        textareaRef.current?.focus();
      } else {
        setError(result.error);
      }
    } catch {
      setError("Impossible d'ajouter la note. Réessayez.");
    }
    setIsSending(false);
  }

  return (
    <form
      className="rounded-lg border bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Label htmlFor="activity-note" className="sr-only">
        Ajouter une note
      </Label>
      <Textarea
        ref={textareaRef}
        id="activity-note"
        value={value}
        rows={2}
        maxLength={MAX_NOTE_LENGTH}
        readOnly={isSending}
        placeholder="Ajouter une note : un échange, une décision, un rappel…"
        aria-describedby={error ? "activity-note-error" : undefined}
        aria-invalid={error ? true : undefined}
        className="min-h-20 resize-none border-0 bg-transparent px-3 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 pb-2.5">
        <div className="flex min-w-0 items-center gap-3 text-muted-foreground text-xs">
          <span className="hidden items-center gap-1 sm:inline-flex">
            <Kbd>Ctrl</Kbd>
            <Kbd>Entrée</Kbd>
            pour envoyer
          </span>
          {remaining <= 500 ? (
            <span className={remaining < 0 ? "text-destructive" : undefined}>{remaining} caractères restants</span>
          ) : null}
        </div>
        <Button type="submit" size="sm" className="cursor-pointer" disabled={isEmpty || isSending}>
          {isSending ? <Spinner /> : null}
          Ajouter la note
        </Button>
      </div>
      {error ? (
        <p id="activity-note-error" role="alert" className="border-t px-3 py-2 text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}
