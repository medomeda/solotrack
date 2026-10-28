import Link from "next/link";

import { ArrowLeft, ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Bas de page d'un constructeur : retour à l'étape précédente, passage à la suivante. */
export function BuilderFooter({
  previous,
  next,
}: {
  previous?: { href: string; label: string };
  next?: { href: string; label: string };
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t pt-6">
      {previous ? (
        <Button asChild variant="ghost" className="cursor-pointer">
          <Link href={previous.href}>
            <ArrowLeft className="size-4" strokeWidth={1.75} />
            {previous.label}
          </Link>
        </Button>
      ) : (
        <span />
      )}
      {next ? (
        <Button asChild className="cursor-pointer">
          <Link href={next.href}>
            {next.label}
            <ArrowRight className="size-4" strokeWidth={1.75} />
          </Link>
        </Button>
      ) : null}
    </div>
  );
}
