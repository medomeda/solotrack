import { cn } from "@/lib/utils";

/** Rendu HTML d'un e-mail dans un cadre isolé : sans script, sans accès à l'application (sandbox vide), jamais injecté dans la page. */
export function HtmlFrame({ html, title, className }: { html: string; title: string; className?: string }) {
  return (
    <iframe
      title={title}
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={html}
      className={cn("block w-full border-0 bg-card", className)}
    />
  );
}
