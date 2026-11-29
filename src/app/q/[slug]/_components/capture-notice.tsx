import type { Ref } from "react";

import { CircleCheck } from "lucide-react";

type CaptureNoticeProps = {
  ref: Ref<HTMLDivElement>;
  /** `unlocked` : capture obligatoire faite (la suite s'affiche dessous) ; `captured` : capture facultative faite. */
  kind: "unlocked" | "captured" | "dismissed";
};

const MESSAGES: Record<CaptureNoticeProps["kind"], string> = {
  unlocked: "Merci, vos coordonnées sont enregistrées. Voici la suite de votre résultat.",
  captured: "Merci, vos coordonnées sont enregistrées.",
  dismissed: "C'est noté : aucune coordonnée n'a été enregistrée. Votre résultat reste affiché sur cette page.",
};

/** Message qui remplace le formulaire de capture ; focalisé à son apparition (le formulaire vient de disparaître). */
export function CaptureNotice({ ref, kind }: CaptureNoticeProps) {
  const isSuccess = kind !== "dismissed";
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      className={
        isSuccess
          ? "flex items-start gap-2 rounded-lg border border-success/30 bg-success-subtle px-4 py-3 text-sm text-success outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          : "border-t pt-6 text-muted-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      }
    >
      {isSuccess ? <CircleCheck className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden /> : null}
      <p>{MESSAGES[kind]}</p>
    </div>
  );
}
