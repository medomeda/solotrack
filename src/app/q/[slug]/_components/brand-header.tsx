import Image from "next/image";

import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { PublicQuizView } from "@/server/services/public-quiz";

type BrandHeaderProps = { brand: PublicQuizView["brand"]; theme: BrandTheme };

/** En-tête de la page publique : logo et nom affiché du profil de marque, liseré à la couleur de marque. */
export function BrandHeader({ brand, theme }: BrandHeaderProps) {
  return (
    <header className="border-b">
      <div aria-hidden className={`h-1 w-full ${theme.dot}`} />
      <div className="mx-auto flex min-h-16 w-full max-w-xl items-center gap-3 px-4 py-3 sm:px-6">
        {brand.logoUrl ? (
          <Image
            src={brand.logoUrl}
            // Nom affiché juste à côté : le logo est alors décoratif
            alt={brand.displayName ? "" : "Logo"}
            width={160}
            height={40}
            unoptimized
            className="h-10 w-auto max-w-40 object-contain"
          />
        ) : null}
        {brand.displayName ? (
          <span className="min-w-0 truncate font-heading font-semibold text-lg leading-7">{brand.displayName}</span>
        ) : null}
      </div>
    </header>
  );
}
