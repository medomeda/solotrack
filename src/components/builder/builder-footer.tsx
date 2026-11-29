import Link from "next/link";

import { ArrowLeft, ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Lien (une page par étape) ou action locale (constructeur sur une seule page). */
export type BuilderFooterTarget = { label: string; href?: string; onClick?: () => void };

function Target({ target, direction }: { target: BuilderFooterTarget; direction: "previous" | "next" }) {
  const icon =
    direction === "previous" ? (
      <ArrowLeft className="size-4" strokeWidth={1.75} />
    ) : (
      <ArrowRight className="size-4" strokeWidth={1.75} />
    );
  const variant = direction === "previous" ? "ghost" : "default";
  const content =
    direction === "previous" ? (
      <>
        {icon}
        {target.label}
      </>
    ) : (
      <>
        {target.label}
        {icon}
      </>
    );
  if (target.href) {
    return (
      <Button asChild variant={variant} className="cursor-pointer">
        <Link href={target.href}>{content}</Link>
      </Button>
    );
  }
  return (
    <Button type="button" variant={variant} className="cursor-pointer" onClick={target.onClick}>
      {content}
    </Button>
  );
}

/** Bas de page d'un constructeur : retour à l'étape précédente, passage à la suivante. */
export function BuilderFooter({ previous, next }: { previous?: BuilderFooterTarget; next?: BuilderFooterTarget }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t pt-6">
      {previous ? <Target target={previous} direction="previous" /> : <span />}
      {next ? <Target target={next} direction="next" /> : null}
    </div>
  );
}
