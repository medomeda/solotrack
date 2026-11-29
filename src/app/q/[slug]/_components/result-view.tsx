import type { RefObject } from "react";

import { ExternalLink } from "lucide-react";

import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { QuizResultView } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

type ResultViewProps = {
  result: QuizResultView;
  theme: BrandTheme;
  headingRef: RefObject<HTMLHeadingElement | null>;
};

/** Page de résultat (principe 70/30) : titre et texte du profil, puis le bouton d'action. Rien d'autre. */
export function ResultView({ result, theme, headingRef }: ResultViewProps) {
  return (
    <section aria-labelledby="resultat-titre" className="space-y-6">
      <div className="space-y-3">
        <p className={cn("font-medium text-sm", theme.text)}>Votre profil</p>
        <h1
          id="resultat-titre"
          ref={headingRef}
          tabIndex={-1}
          className="whitespace-pre-line font-heading font-semibold text-3xl leading-9 outline-none"
        >
          {result.title}
        </h1>
      </div>
      {result.text ? <p className="max-w-[70ch] whitespace-pre-line text-base leading-7">{result.text}</p> : null}
      {result.ctaUrl && result.ctaLabel ? (
        <a
          href={result.ctaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-5 py-3 text-center font-medium text-base outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-auto",
            theme.solid,
          )}
        >
          {result.ctaLabel}
          <ExternalLink className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">(s'ouvre dans un nouvel onglet)</span>
        </a>
      ) : null}
    </section>
  );
}
