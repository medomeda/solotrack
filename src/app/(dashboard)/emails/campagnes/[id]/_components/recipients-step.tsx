"use client";

import { useState } from "react";

import Link from "next/link";

import { UserMinus } from "lucide-react";
import { toast } from "sonner";

import { ColorDot } from "@/components/color-dot";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EmailTargetMode } from "@/db/constants";
import { CAMPAIGN_FIELD_IDS, describeEmailError, displayName, formatNumber, plural } from "@/lib/email-ui";
import { removeContactsFromCampaignAction, updateCampaignAction } from "@/server/actions/email-campaigns";
import type { TagOption } from "@/server/services/contact-types";
import type { SelectionContact } from "@/server/services/email-campaign-selection";

import { RecipientSummary } from "./recipient-summary";

export type TargetState = {
  mode: EmailTargetMode | null;
  segmentId: string | null;
  tagIds: string[];
};

const MODES: ReadonlyArray<{ value: EmailTargetMode; label: string; description: string }> = [
  { value: "segment", label: "Un Segment enregistré", description: "Le Segment est réévalué au moment de l'envoi." },
  {
    value: "tags",
    label: "Une ou plusieurs Étiquettes",
    description: "Les contacts qui portent l'une au moins des Étiquettes choisies.",
  },
  {
    value: "selection",
    label: "Une sélection de contacts",
    description: "Une liste fixe, depuis la Liste des contacts ou une fiche.",
  },
  {
    value: "all",
    label: "Tous les contacts éligibles",
    description: "Toute votre base, restreinte aux contacts qui ont donné leur consentement.",
  },
];

type RecipientsStepProps = {
  campaignId: string;
  isReadOnly: boolean;
  segments: Array<{ id: string; name: string }>;
  tags: TagOption[];
  initialTarget: TargetState;
  initialSelection: SelectionContact[];
  initialSelectionCount: number;
  /** Informe l'éditeur de l'état du ciblage (contrôles avant envoi, récapitulatif, retour sur l'étape). */
  onTargetChange: (snapshot: TargetSnapshot) => void;
};

export type TargetSnapshot = {
  hasTarget: boolean;
  target: TargetState;
  selection: SelectionContact[];
  selectionCount: number;
};

/** Étape « Destinataires » : un seul des quatre modes de ciblage, enregistré dès qu'il est complet, avec décompte en direct. */
export function RecipientsStep({
  campaignId,
  isReadOnly,
  segments,
  tags,
  initialTarget,
  initialSelection,
  initialSelectionCount,
  onTargetChange,
}: RecipientsStepProps) {
  const [target, setTarget] = useState<TargetState>(initialTarget);
  const [selection, setSelection] = useState<SelectionContact[]>(initialSelection);
  const [selectionCount, setSelectionCount] = useState(initialSelectionCount);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const savedKey = `${target.mode}:${target.segmentId ?? ""}:${[...target.tagIds].sort().join(",")}:${selectionCount}:${version}`;

  function publish(nextTarget: TargetState, nextSelection: SelectionContact[], nextCount: number, hasTarget: boolean) {
    onTargetChange({ hasTarget, target: nextTarget, selection: nextSelection, selectionCount: nextCount });
  }

  async function save(next: TargetState, payload: unknown, nextSelection = selection, nextCount = selectionCount) {
    setError(null);
    const previous = target;
    setTarget(next);
    const result = await updateCampaignAction({ campaignId, target: payload });
    if (!result.success) {
      setTarget(previous);
      setError(describeEmailError(result));
      return;
    }
    setVersion((current) => current + 1);
    publish(next, nextSelection, nextCount, payload !== null && !(next.mode === "selection" && nextCount === 0));
  }

  function chooseMode(mode: EmailTargetMode) {
    if (isReadOnly || mode === target.mode) return;
    if (mode === "all" || mode === "selection") {
      if (mode === "all") {
        setSelection([]);
        setSelectionCount(0);
        void save({ mode, segmentId: null, tagIds: [] }, { mode }, [], 0);
        return;
      }
      void save({ mode, segmentId: null, tagIds: [] }, { mode });
      return;
    }
    // Segment et Étiquettes : le mode est noté, l'enregistrement attend le choix
    const pending = { mode, segmentId: null, tagIds: [] };
    setTarget(pending);
    setSelection([]);
    setSelectionCount(0);
    publish(pending, [], 0, false);
    void (async () => {
      const result = await updateCampaignAction({ campaignId, target: null });
      if (!result.success) setError(describeEmailError(result));
      else setVersion((current) => current + 1);
    })();
  }

  function chooseSegment(segmentId: string) {
    void save({ mode: "segment", segmentId, tagIds: [] }, { mode: "segment", segmentId });
  }

  function toggleTag(tagId: string) {
    const tagIds = target.tagIds.includes(tagId)
      ? target.tagIds.filter((id) => id !== tagId)
      : [...target.tagIds, tagId];
    const next = { mode: "tags" as const, segmentId: null, tagIds };
    void save(next, tagIds.length > 0 ? { mode: "tags", tagIds } : null);
  }

  async function removeFromSelection(contact: SelectionContact) {
    const result = await removeContactsFromCampaignAction({ campaignId, contactIds: [contact.id] });
    if (!result.success) {
      toast.error(describeEmailError(result));
      return;
    }
    const remaining = selection.filter((item) => item.id !== contact.id);
    setSelection(remaining);
    setSelectionCount(result.data.selectionCount);
    publish(target, remaining, result.data.selectionCount, result.data.selectionCount > 0);
    toast.success(`${displayName(contact)} retiré(e) de la sélection`);
  }

  return (
    <div className="space-y-8">
      <fieldset className="space-y-3">
        <legend className="font-semibold text-base">À qui envoyer cette campagne ?</legend>
        <RadioGroup
          id={CAMPAIGN_FIELD_IDS.target}
          value={target.mode ?? ""}
          onValueChange={(value) => chooseMode(value as EmailTargetMode)}
          disabled={isReadOnly}
          aria-label="Mode de ciblage"
          className="gap-2"
        >
          {MODES.map((mode) => {
            const inputId = `target-${mode.value}`;
            return (
              <Label
                key={mode.value}
                htmlFor={inputId}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent"
              >
                <RadioGroupItem id={inputId} value={mode.value} className="mt-0.5 cursor-pointer" />
                <span className="space-y-0.5">
                  <span className="block font-medium text-sm">{mode.label}</span>
                  <span className="block text-muted-foreground text-xs">{mode.description}</span>
                </span>
              </Label>
            );
          })}
        </RadioGroup>
      </fieldset>

      {target.mode === "segment" ? (
        <div className="space-y-1.5">
          <Label htmlFor="target-segment-select">Segment</Label>
          {segments.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun Segment enregistré.{" "}
              <Link href="/contacts" className="cursor-pointer text-primary underline underline-offset-4">
                Filtrez la Liste des contacts
              </Link>{" "}
              puis enregistrez le filtre comme Segment.
            </p>
          ) : (
            <Select value={target.segmentId ?? ""} onValueChange={chooseSegment} disabled={isReadOnly}>
              <SelectTrigger id="target-segment-select" className="w-full cursor-pointer sm:w-80">
                <SelectValue placeholder="Choisir un Segment" />
              </SelectTrigger>
              <SelectContent>
                {segments.map((segment) => (
                  <SelectItem key={segment.id} value={segment.id} className="cursor-pointer">
                    {segment.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      ) : null}

      {target.mode === "tags" ? (
        <fieldset className="space-y-2">
          <legend className="font-medium text-sm">Étiquettes (l'une au moins)</legend>
          {tags.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune Étiquette n'existe encore.</p>
          ) : (
            <ul className="grid gap-1 sm:grid-cols-2">
              {tags.map((tag) => {
                const id = `target-tag-${tag.id}`;
                return (
                  <li key={tag.id}>
                    <Label
                      htmlFor={id}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 font-normal hover:bg-accent"
                    >
                      <Checkbox
                        id={id}
                        className="cursor-pointer"
                        disabled={isReadOnly}
                        checked={target.tagIds.includes(tag.id)}
                        onCheckedChange={() => toggleTag(tag.id)}
                      />
                      <ColorDot color={tag.color} />
                      <span className="min-w-0 flex-1 truncate text-sm">{tag.name}</span>
                    </Label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
      ) : null}

      {target.mode === "selection" ? (
        <section aria-label="Contacts sélectionnés" className="space-y-2">
          <h3 className="font-medium text-sm">
            {formatNumber(selectionCount)} {plural(selectionCount, "contact sélectionné", "contacts sélectionnés")}
          </h3>
          {selectionCount === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun contact pour le moment. Depuis la{" "}
              <Link href="/contacts" className="cursor-pointer text-primary underline underline-offset-4">
                Liste des contacts
              </Link>
              , cochez des contacts puis choisissez « Envoyer une campagne », ou ouvrez une fiche contact et choisissez
              « Plus d'actions », « Ajouter à une campagne ».
            </p>
          ) : (
            <>
              <ul className="divide-y rounded-lg border">
                {selection.map((contact) => (
                  <li key={contact.id} className="flex min-h-12 items-center gap-3 px-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{displayName(contact)}</span>
                      <span className="block truncate text-muted-foreground text-xs">{contact.email}</span>
                    </span>
                    {isReadOnly ? null : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="cursor-pointer max-md:h-11"
                        aria-label={`Retirer ${displayName(contact)} de la sélection`}
                        onClick={() => void removeFromSelection(contact)}
                      >
                        <UserMinus />
                        Retirer
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {selectionCount > selection.length ? (
                <p className="text-muted-foreground text-xs">
                  Les {formatNumber(selection.length)} premiers contacts sont affichés ; la liste en compte{" "}
                  {formatNumber(selectionCount)}.
                </p>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      {target.mode ? (
        <section aria-label="Décompte des destinataires" className="space-y-3 border-t pt-6">
          <h3 className="font-semibold text-base">Destinataires</h3>
          <RecipientSummary
            campaignId={campaignId}
            refreshKey={savedKey}
            showList={false}
            isSingleContact={target.mode === "selection" && selectionCount === 1}
          />
        </section>
      ) : null}
    </div>
  );
}
