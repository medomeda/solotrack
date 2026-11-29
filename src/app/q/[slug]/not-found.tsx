import { CircleOff } from "lucide-react";

/** Réponse unique pour une adresse inconnue, un brouillon, un quiz dépublié ou archivé : rien n'est révélé. */
export default function QuizNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-4 py-12 sm:px-6">
      <CircleOff className="size-6 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      <h1 className="font-heading font-semibold text-3xl leading-9">Ce quiz n'est pas disponible</h1>
      <p className="max-w-[60ch] text-base text-muted-foreground leading-7">
        Le lien est peut-être incomplet, ou ce quiz n'est plus en ligne. Vérifiez l'adresse reçue ou contactez la
        personne qui vous l'a envoyée.
      </p>
    </main>
  );
}
