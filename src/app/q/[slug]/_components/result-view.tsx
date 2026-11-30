import type { ReactNode, RefObject } from "react";

import { ExternalLink } from "lucide-react";

import { QuizScore } from "@/components/lead-magnets/quiz-score";
import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { QuizResultView } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

import { resultSectionsOf } from "./result-sections";

type ResultViewProps = {
  result: QuizResultView;
  theme: BrandTheme;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Placé entre le texte et la suite du résultat (ex. confirmation du déblocage après la capture obligatoire). */
  notice?: ReactNode;
  /** Placé sous le résultat (formulaire de capture différée, confirmation). */
  children?: ReactNode;
};

/**
 * Page de résultat (principe 70/30) : titre et texte du profil, puis, s'ils sont remplis, forces, axes de progrès et
 * recommandations, puis le bouton d'action. `details` nul (capture obligatoire non faite) : titre et texte seulement.
 */
export function ResultView({ result, theme, headingRef, notice, children }: ResultViewProps) {
  const sections = resultSectionsOf(result.details);
  const cta = result.details?.ctaUrl && result.details.ctaLabel ? result.details : null;

  return (
    <div className="space-y-10">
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
        {result.score ? <QuizScore total={result.score.total} max={result.score.max} theme={theme} /> : null}
        {result.text ? <p className="max-w-[70ch] whitespace-pre-line text-base leading-7">{result.text}</p> : null}

        {notice}

        {sections.map((section) => (
          <div key={section.key} className="space-y-3">
            <h2 className="font-heading font-semibold text-lg leading-7">{section.title}</h2>
            <ul className="space-y-2.5">
              {section.items.map((item, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: liste figée du profil, deux éléments peuvent être identiques
                <li key={`${index}-${item}`} className="flex gap-3 text-base leading-6">
                  <span aria-hidden className={cn("mt-2.5 size-1.5 shrink-0 rounded-full", theme.dot)} />
                  <span className="min-w-0 whitespace-pre-line break-words">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}

        {cta ? (
          <a
            href={cta.ctaUrl ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-5 py-3 text-center font-medium text-base outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-auto",
              theme.solid,
            )}
          >
            {cta.ctaLabel}
            <ExternalLink className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="sr-only">(s'ouvre dans un nouvel onglet)</span>
          </a>
        ) : null}
      </section>

      {children}
    </div>
  );
}
