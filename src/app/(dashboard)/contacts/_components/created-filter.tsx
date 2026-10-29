"use client";

import { useEffect, useId, useState } from "react";

import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONTACT_WITHIN_DAYS_MAX } from "@/server/schemas/contact-filters";

import { filterButtonLabel } from "./contact-list-helpers";

export type CreatedRange = { from: string | null; to: string | null; withinDays: number | null };

type CreatedFilterProps = {
  from: string | null;
  to: string | null;
  withinDays: number | null;
  onChange: (range: CreatedRange) => void;
  disabled?: boolean;
};

const PRESET_DAYS = [7, 30, 90] as const;

/**
 * Filtre « Créé » : dates fixes (depuis le / jusqu'au, bornes incluses) OU durée glissante
 * (« depuis moins de N jours »). La durée et la date de début s'excluent : choisir l'une efface l'autre.
 */
export function CreatedFilter({ from, to, withinDays, onChange, disabled = false }: CreatedFilterProps) {
  const baseId = useId();
  // État local : un champ date en cours de saisie vaut "" et ne doit pas être réécrit par le serveur
  const [localFrom, setLocalFrom] = useState(from ?? "");
  const [localTo, setLocalTo] = useState(to ?? "");
  const [localDays, setLocalDays] = useState(withinDays ? String(withinDays) : "");
  useEffect(() => setLocalFrom(from ?? ""), [from]);
  useEffect(() => setLocalTo(to ?? ""), [to]);
  useEffect(() => setLocalDays(withinDays ? String(withinDays) : ""), [withinDays]);

  const count = (from ? 1 : 0) + (to ? 1 : 0) + (withinDays ? 1 : 0);
  const isInverted = from !== null && to !== null && from > to;

  function applyDays(raw: string) {
    setLocalDays(raw);
    const value = Number(raw);
    if (raw === "") onChange({ from, to, withinDays: null });
    else if (Number.isInteger(value) && value >= 1 && value <= CONTACT_WITHIN_DAYS_MAX) {
      setLocalFrom("");
      onChange({ from: null, to, withinDays: value });
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={count > 0 ? "secondary" : "outline"}
          size="sm"
          className="cursor-pointer max-md:h-9"
          disabled={disabled}
        >
          {filterButtonLabel("Créé", count)}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-3 p-3">
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 font-medium text-sm leading-none">Créé depuis moins de</legend>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_DAYS.map((days) => (
              <Button
                key={days}
                type="button"
                size="sm"
                variant={withinDays === days ? "secondary" : "outline"}
                aria-pressed={withinDays === days}
                className="cursor-pointer"
                onClick={() => applyDays(withinDays === days ? "" : String(days))}
              >
                {days} jours
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor={`${baseId}-days`} className="sr-only">
              Nombre de jours
            </Label>
            <Input
              id={`${baseId}-days`}
              type="number"
              inputMode="numeric"
              min={1}
              max={CONTACT_WITHIN_DAYS_MAX}
              step={1}
              placeholder="Autre durée"
              value={localDays}
              onChange={(event) => applyDays(event.target.value)}
              className="w-32"
            />
            <span className="text-muted-foreground text-sm">jours</span>
          </div>
        </fieldset>
        <div className="grid gap-1.5">
          <Label htmlFor={`${baseId}-from`}>Créé depuis le</Label>
          <Input
            id={`${baseId}-from`}
            type="date"
            value={localFrom}
            max={to ?? undefined}
            onChange={(event) => {
              setLocalFrom(event.target.value);
              if (event.target.value) setLocalDays("");
              onChange({ from: event.target.value || null, to, withinDays: event.target.value ? null : withinDays });
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${baseId}-to`}>Créé jusqu'au</Label>
          <Input
            id={`${baseId}-to`}
            type="date"
            value={localTo}
            min={from ?? undefined}
            onChange={(event) => {
              setLocalTo(event.target.value);
              onChange({ from, to: event.target.value || null, withinDays });
            }}
          />
        </div>
        {isInverted ? (
          <p role="alert" className="text-destructive text-xs">
            La date de début doit précéder la date de fin.
          </p>
        ) : null}
        {count > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            onClick={() => onChange({ from: null, to: null, withinDays: null })}
          >
            Effacer les dates
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
