"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { QUIZ_TITLE_MAX_LENGTH } from "@/db/constants";
import { createQuizAction } from "@/server/actions/quizzes";
import { createQuizSchema } from "@/server/schemas/quizzes";

/** Crée le brouillon puis ouvre le constructeur sur l'étape Informations. */
export function CreateQuizForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    // Validation immédiate (doublée côté serveur)
    const parsed = createQuizSchema.safeParse({ title });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Titre invalide");
      return;
    }
    setIsPending(true);
    setError(null);
    const result = await createQuizAction(parsed.data);
    if (!result.success) {
      setIsPending(false);
      setError(result.error);
      return;
    }
    router.push(`/lead-magnets/quiz/${result.data.id}`);
  }

  return (
    <form onSubmit={submit} className="mt-auto space-y-3" noValidate>
      <div className="grid gap-1.5">
        <Label htmlFor="new-quiz-title">Titre du quiz</Label>
        <Input
          id="new-quiz-title"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(null);
          }}
          maxLength={QUIZ_TITLE_MAX_LENGTH}
          placeholder="Ex. Talent Impact"
          autoComplete="off"
          className="max-w-md md:text-sm"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "new-quiz-error" : "new-quiz-hint"}
        />
        {error ? (
          <p id="new-quiz-error" className="text-destructive text-sm">
            {error}
          </p>
        ) : (
          <p id="new-quiz-hint" className="text-muted-foreground text-xs">
            Modifiable ensuite ; l'adresse publique est proposée depuis le titre.
          </p>
        )}
      </div>
      <Button type="submit" className="cursor-pointer" disabled={isPending}>
        {isPending ? <Spinner aria-label="Création en cours" /> : null}
        Créer le quiz
        <ArrowRight className="size-4" strokeWidth={1.75} />
      </Button>
    </form>
  );
}
