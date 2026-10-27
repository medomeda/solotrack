import Link from "next/link";

import { FlaskConical } from "lucide-react";

export function PreviewBanner() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-warning-subtle px-4 py-2 text-sm text-warning lg:px-6">
      <FlaskConical className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-medium">Aperçu du produit.</span> Données fictives : ces écrans montrent les phases à
        venir, ils ne sont pas encore branchés à la base.
      </p>
      <Link href="/contacts" className="cursor-pointer font-medium underline underline-offset-4">
        Retour à l'application
      </Link>
    </div>
  );
}
