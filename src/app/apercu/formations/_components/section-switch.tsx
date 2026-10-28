"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const SECTIONS = [
  {
    href: "/apercu/formations",
    label: "Formations",
    detail: "Parcours pédagogiques, avec élèves et progression",
  },
  {
    href: "/apercu/formations/produits-digitaux",
    label: "Produits digitaux",
    detail: "Ebooks, modèles, masterclass : on achète, on reçoit",
  },
] as const;

/** Les deux univers du module, séparés : on ne crée ni ne gère une formation comme un produit digital. */
export function SectionSwitch() {
  const pathname = usePathname();
  const isProducts = pathname.startsWith("/apercu/formations/produits-digitaux");
  return (
    <nav aria-label="Formations ou produits digitaux" className="grid gap-2 sm:grid-cols-2">
      {SECTIONS.map((section, index) => {
        const isActive = (index === 1) === isProducts;
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "cursor-pointer rounded-lg border px-4 py-3 transition-colors",
              isActive ? "border-primary bg-accent" : "text-muted-foreground hover:bg-muted",
            )}
          >
            <span className={cn("block font-heading font-semibold text-lg leading-6", isActive && "text-foreground")}>
              {section.label}
            </span>
            <span className="block text-sm">{section.detail}</span>
          </Link>
        );
      })}
    </nav>
  );
}
