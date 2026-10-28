"use client";

import { useEffect, useId, useState } from "react";

import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { filterButtonLabel } from "./contact-list-helpers";

type CreatedFilterProps = {
  from: string | null;
  to: string | null;
  onChange: (range: { from: string | null; to: string | null }) => void;
  disabled?: boolean;
};

/** Filtre « Créé » : deux champs date (depuis le / jusqu'au), bornes incluses. */
export function CreatedFilter({ from, to, onChange, disabled = false }: CreatedFilterProps) {
  const baseId = useId();
  // État local : un champ date en cours de saisie vaut "" et ne doit pas être réécrit par le serveur
  const [localFrom, setLocalFrom] = useState(from ?? "");
  const [localTo, setLocalTo] = useState(to ?? "");
  useEffect(() => setLocalFrom(from ?? ""), [from]);
  useEffect(() => setLocalTo(to ?? ""), [to]);

  const count = (from ? 1 : 0) + (to ? 1 : 0);
  const isInverted = from !== null && to !== null && from > to;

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
      <PopoverContent align="start" className="w-64 gap-3 p-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${baseId}-from`}>Créé depuis le</Label>
          <Input
            id={`${baseId}-from`}
            type="date"
            value={localFrom}
            max={to ?? undefined}
            onChange={(event) => {
              setLocalFrom(event.target.value);
              onChange({ from: event.target.value || null, to });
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
              onChange({ from, to: event.target.value || null });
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
            onClick={() => onChange({ from: null, to: null })}
          >
            Effacer les dates
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
