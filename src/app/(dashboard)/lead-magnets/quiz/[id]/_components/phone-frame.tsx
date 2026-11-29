"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { BatteryFull, Signal, Wifi } from "lucide-react";

/** Écran virtuel d'un téléphone courant (points CSS) : le contenu y est mis en page à cette taille, puis réduit. */
const SCREEN = { width: 390, height: 780 } as const;
const BEZEL = 12;
const FRAME = { width: SCREEN.width + BEZEL * 2, height: SCREEN.height + BEZEL * 2 } as const;
/** Hauteur réservée autour de l'aperçu (en-tête, bascule, légende) quand on ajuste à la fenêtre. */
const RESERVED_HEIGHT = 200;
const MIN_SCALE = 0.45;

/**
 * Cadre de téléphone réaliste (coins arrondis, îlot, barre d'état, indicateur d'accueil, boutons latéraux), en jetons
 * du thème uniquement. Le contenu est rendu à 390 × 780 points puis mis à l'échelle pour tenir dans la largeur du
 * panneau et la hauteur de la fenêtre : la mise en page est celle d'un vrai téléphone, pas celle d'une colonne étroite.
 */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => {
      // Quelques pixels de marge : les boutons latéraux débordent du cadre
      const byWidth = (element.clientWidth - 8) / FRAME.width;
      const byHeight = Math.max(420, window.innerHeight - RESERVED_HEIGHT) / FRAME.height;
      setScale(Math.max(MIN_SCALE, Math.min(1, byWidth, byHeight)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const value = scale ?? 1;

  return (
    <div ref={containerRef} className="w-full">
      <div
        className="relative mx-auto"
        style={{
          width: FRAME.width * value,
          height: FRAME.height * value,
          // Avant la première mesure : place réservée, rien d'affiché (évite un saut de taille)
          visibility: scale === null ? "hidden" : "visible",
        }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: FRAME.width, height: FRAME.height, transform: `scale(${value})` }}
        >
          {/* Boutons latéraux : silencieux, volume, marche */}
          <span
            aria-hidden
            className="absolute top-[118px] -left-[3px] h-7 w-[3px] rounded-l-sm bg-foreground dark:bg-sidebar dark:ring-1 dark:ring-border"
          />
          <span
            aria-hidden
            className="absolute top-[170px] -left-[3px] h-14 w-[3px] rounded-l-sm bg-foreground dark:bg-sidebar dark:ring-1 dark:ring-border"
          />
          <span
            aria-hidden
            className="absolute top-[238px] -left-[3px] h-14 w-[3px] rounded-l-sm bg-foreground dark:bg-sidebar dark:ring-1 dark:ring-border"
          />
          <span
            aria-hidden
            className="absolute top-[190px] -right-[3px] h-20 w-[3px] rounded-r-sm bg-foreground dark:bg-sidebar dark:ring-1 dark:ring-border"
          />

          <div className="h-full w-full rounded-[3.25rem] bg-foreground p-3 ring-1 ring-border dark:bg-sidebar">
            <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[2.5rem] bg-background">
              <div aria-hidden className="relative flex h-[52px] shrink-0 items-center justify-between px-8 pt-1">
                <span className="w-14 font-semibold text-[15px] tabular-nums">9:41</span>
                <span className="absolute top-[11px] left-1/2 h-[31px] w-[112px] -translate-x-1/2 rounded-full bg-foreground dark:bg-sidebar" />
                <span className="flex w-14 items-center justify-end gap-1">
                  <Signal className="size-4" strokeWidth={2.25} />
                  <Wifi className="size-4" strokeWidth={2.25} />
                  <BatteryFull className="size-5" strokeWidth={1.75} />
                </span>
              </div>
              {/* Zone défilante : la molette fonctionne, le contenu reste inerte (rien de cliquable ni de focalisable) */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8 [scrollbar-width:none]">
                {children}
              </div>
              <span
                aria-hidden
                className="absolute bottom-2 left-1/2 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-foreground/80"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
