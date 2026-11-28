"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addContactNoteAction } from "@/server/actions/contact-activities";
import { MAX_NOTE_LENGTH, type NoteKind } from "@/server/schemas/contact-activities";
import type { ContactActivity } from "@/server/services/contact-types";

/** Canevas proposé pour une note de séance ; retiré si l'on revient à une note libre sans l'avoir rempli. */
export const SESSION_TEMPLATE = "Objectif de la séance :\n\n\nCe qui a été travaillé :\n\n\nProchaine étape :\n";

const PLACEHOLDERS: Record<NoteKind, string> = {
  note: "Ajouter une note : un échange, une décision, un rappel…",
  session: "Compte rendu de la séance",
};

type NoteComposerProps = { contactId: string; onAdded: (activity: ContactActivity) => void };

/**
 * Saisie d'une note datée sur le fil, libre ou de séance (canevas pré-rempli).
 * Ctrl/Cmd + Entrée envoie, le texte est conservé en cas d'échec.
 */
export function NoteComposer({ contactId, onAdded }: NoteComposerProps) {
  const [kind, setKind] = useState<NoteKind>("note");
  const [value, setValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Un canevas de séance laissé tel quel ne vaut pas une note
  const isEmpty = value.trim() === "" || value === SESSION_TEMPLATE;
  const remaining = MAX_NOTE_LENGTH - value.length;

  async function send() {
    if (isSending || isEmpty) return;
    setIsSending(true);
    setError(null);
    try {
      const result = await addContactNoteAction({ contactId, content: value, kind });
      if (result.success) {
        setValue(kind === "session" ? SESSION_TEMPLATE : "");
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

  function changeKind(next: string) {
    if (next !== "note" && next !== "session") return;
    setKind(next);
    if (next === "session" && value.trim() === "") setValue(SESSION_TEMPLATE);
    if (next === "note" && value === SESSION_TEMPLATE) setValue("");
    textareaRef.current?.focus();
  }

  return (
    <form
      className="rounded-lg border bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div className="flex items-center justify-between gap-3 px-3 pt-2.5">
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          spacing={0}
          value={kind}
          onValueChange={changeKind}
          aria-label="Sorte de note"
        >
          <ToggleGroupItem
            value="note"
            className="cursor-pointer px-2.5 text-muted-foreground text-xs data-[state=on]:bg-accent data-[state=on]:font-medium data-[state=on]:text-accent-foreground"
          >
            Note
          </ToggleGroupItem>
          <ToggleGroupItem
            value="session"
            className="cursor-pointer px-2.5 text-muted-foreground text-xs data-[state=on]:bg-accent data-[state=on]:font-medium data-[state=on]:text-accent-foreground"
          >
            Note de séance
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <Label htmlFor="activity-note" className="sr-only">
        {kind === "session" ? "Ajouter une note de séance" : "Ajouter une note"}
      </Label>
      <Textarea
        ref={textareaRef}
        id="activity-note"
        value={value}
        rows={kind === "session" ? 9 : 2}
        maxLength={MAX_NOTE_LENGTH}
        readOnly={isSending}
        placeholder={PLACEHOLDERS[kind]}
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
          {kind === "session" ? "Enregistrer la séance" : "Ajouter la note"}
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
