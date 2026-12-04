"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

export type SectionTab = { readonly href: string; readonly label: string; readonly exact?: boolean };

/** Onglets de navigation entre les écrans d'un même module (liens, pas d'état local). */
export function SectionTabs({ items, label }: { items: readonly SectionTab[]; label: string }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);

  // Mobile : la barre défile horizontalement ; on amène l'onglet actif dans la zone visible.
  // biome-ignore lint/correctness/useExhaustiveDependencies: recalcul voulu à chaque changement de page
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const isHidden =
      active.offsetLeft < nav.scrollLeft || active.offsetLeft + active.offsetWidth > nav.scrollLeft + nav.clientWidth;
    if (isHidden) nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    <nav ref={navRef} aria-label={label} className="relative flex gap-1 overflow-x-auto border-b">
      {items.map((item) => {
        const isActive = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 cursor-pointer border-b-2 px-3 py-2.5 text-sm transition-colors",
              isActive
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
