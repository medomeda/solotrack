"use client";

import { useEffect, useId, useState } from "react";

import { CalendarRange } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  DASHBOARD_CUSTOM_MAX_DAYS,
  DASHBOARD_PERIOD_LABELS,
  DASHBOARD_PERIOD_PRESETS,
  type DashboardPeriodKind,
  type DashboardPeriodPreset,
} from "@/server/schemas/dashboard-period";

import { usePeriodNavigation } from "./period-context";

type PeriodSelectorProps = {
  kind: DashboardPeriodKind;
  from: string;
  to: string;
  /** Jour civil courant à Paris : borne maximale du choix personnalisé. */
  today: string;
};

const DAY_MS = 86_400_000;

/** Libellés courts, affichés sur petit écran (le nom accessible reste le libellé complet). */
const SHORT_LABELS: Record<DashboardPeriodPreset, string> = {
  "7j": "7 j",
  "30j": "30 j",
  "12m": "12 m",
  tout: "Tout",
};

/** Segment du contrôle : même apparence pour les préréglages et « Personnalisé ». */
const SEGMENT_CLASS =
  "h-7 cursor-pointer rounded-[5px] border-0 px-2.5 font-medium text-muted-foreground text-sm shadow-none transition-colors hover:bg-transparent hover:text-foreground sm:px-3";
const SEGMENT_ACTIVE_CLASS = "bg-card text-foreground ring-1 ring-border hover:bg-card";

/** Message d'aide si la période personnalisée est incomplète ou invalide, sinon null. */
function validateCustomRange(from: string, to: string): string | null {
  if (!from || !to) return "Choisissez une date de début et une date de fin.";
  if (from > to) return "La date de début doit précéder la date de fin.";
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  if (days > DASHBOARD_CUSTOM_MAX_DAYS) return "La période ne peut pas dépasser 3 ans.";
  return null;
}

/**
 * Contrôle segmenté de la période : 7 j, 30 j, 12 mois, Tout et « Personnalisé » (dates libres dans une fenêtre).
 * La sélection s'affiche immédiatement ; la période vit dans l'adresse. Rien ne bouge pendant le chargement.
 */
export function PeriodSelector({ kind, from, to, today }: PeriodSelectorProps) {
  const baseId = useId();
  const { isPending, navigate } = usePeriodNavigation();
  const [selected, setSelected] = useState<DashboardPeriodKind>(kind);
  const [isOpen, setIsOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState(from);
  const [customTo, setCustomTo] = useState(to);
  useEffect(() => setSelected(kind), [kind]);

  const customError = validateCustomRange(customFrom, customTo);
  const isCustom = selected === "perso";

  return (
    <div className="flex items-center gap-2">
      <div className="inline-flex items-center gap-0.5 rounded-md bg-muted p-0.5">
        <ToggleGroup
          type="single"
          spacing={0}
          value={isCustom ? "" : selected}
          onValueChange={(value) => {
            if (!value || value === selected) return;
            setSelected(value as DashboardPeriodPreset);
            navigate({ kind: value as DashboardPeriodPreset, from, to });
          }}
          aria-label="Période"
          className="gap-0.5"
        >
          {DASHBOARD_PERIOD_PRESETS.map((preset) => (
            <ToggleGroupItem
              key={preset}
              value={preset}
              aria-label={DASHBOARD_PERIOD_LABELS[preset]}
              className={cn(
                SEGMENT_CLASS,
                "data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-border",
              )}
            >
              <span className="sm:hidden">{SHORT_LABELS[preset]}</span>
              <span className="hidden sm:inline">{DASHBOARD_PERIOD_LABELS[preset]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Popover
          open={isOpen}
          onOpenChange={(open) => {
            setIsOpen(open);
            if (open) {
              setCustomFrom(from);
              setCustomTo(to);
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              aria-pressed={isCustom}
              aria-label={DASHBOARD_PERIOD_LABELS.perso}
              className={cn(SEGMENT_CLASS, "gap-1.5", isCustom && SEGMENT_ACTIVE_CLASS)}
            >
              <CalendarRange className="size-3.5" aria-hidden />
              <span className="hidden sm:inline">{DASHBOARD_PERIOD_LABELS.perso}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 gap-3 p-3">
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (customError) return;
                setIsOpen(false);
                setSelected("perso");
                navigate({ kind: "perso", from: customFrom, to: customTo });
              }}
            >
              <p className="font-medium text-sm leading-none">Période personnalisée</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${baseId}-from`}>Du</Label>
                  <Input
                    id={`${baseId}-from`}
                    type="date"
                    value={customFrom}
                    max={today}
                    onChange={(event) => setCustomFrom(event.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${baseId}-to`}>Au</Label>
                  <Input
                    id={`${baseId}-to`}
                    type="date"
                    value={customTo}
                    max={today}
                    onChange={(event) => setCustomTo(event.target.value)}
                  />
                </div>
              </div>
              {/* Hauteur réservée : le bouton ne saute pas quand le message apparaît */}
              <p className="min-h-4 text-muted-foreground text-xs" role="status">
                {customError}
              </p>
              <Button type="submit" size="sm" className="cursor-pointer" disabled={customError !== null}>
                Appliquer
              </Button>
            </form>
          </PopoverContent>
        </Popover>
      </div>

      {/* Emplacement réservé : l'indicateur n'écarte rien en apparaissant */}
      <span className="inline-flex size-4 items-center justify-center text-muted-foreground" aria-hidden={!isPending}>
        {isPending ? <Spinner aria-label="Mise à jour" /> : null}
      </span>
    </div>
  );
}
