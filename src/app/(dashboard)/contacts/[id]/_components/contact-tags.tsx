"use client";

import { useState, useTransition } from "react";

import { Tags } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addTagToContactAction, removeTagFromContactAction } from "@/server/actions/contacts";
import type { TagOption } from "@/server/services/contact-types";

import { ColorDot } from "../../_components/color-dot";
import { FieldRow } from "./field-row";

type ContactTagsProps = {
  contactId: string;
  initialTags: TagOption[];
  availableTags: TagOption[];
  isReadOnly: boolean;
};

/** Étiquettes du contact : pastilles et sélecteur à cases à cocher (aucune création ni suppression d'étiquette ici). */
export function ContactTags({ contactId, initialTags, availableTags, isReadOnly }: ContactTagsProps) {
  const [tags, setTags] = useState(initialTags);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const selectedIds = new Set(tags.map((tag) => tag.id));

  function toggle(tagId: string, isChecked: boolean) {
    setError(null);
    startTransition(async () => {
      const input = { contactId, tagId };
      const result = isChecked ? await addTagToContactAction(input) : await removeTagFromContactAction(input);
      if (result.success) setTags(result.data.tags);
      else setError(result.error);
    });
  }

  return (
    <FieldRow label="Étiquettes">
      <div className="flex flex-wrap items-center gap-2 sm:min-h-8">
        {tags.length > 0 ? (
          <ul className="flex flex-wrap gap-1" aria-label="Étiquettes du contact">
            {tags.map((tag) => (
              <li key={tag.id}>
                <Badge variant="outline" className="gap-1.5 rounded-sm">
                  <ColorDot color={tag.color} />
                  {tag.name}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground text-sm">Aucune étiquette</span>
        )}

        {isReadOnly ? null : (
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="cursor-pointer">
                <Tags />
                Modifier les étiquettes
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start">
              {availableTags.length === 0 ? (
                <p className="text-muted-foreground text-sm">Aucune étiquette n'existe dans cet espace de travail.</p>
              ) : (
                <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
                  {availableTags.map((tag) => {
                    const checkboxId = `contact-tag-${tag.id}`;
                    return (
                      <li key={tag.id} className="flex items-center gap-2">
                        <Checkbox
                          id={checkboxId}
                          className="cursor-pointer"
                          checked={selectedIds.has(tag.id)}
                          disabled={isPending}
                          onCheckedChange={(checked) => toggle(tag.id, checked === true)}
                        />
                        <Label htmlFor={checkboxId} className="cursor-pointer gap-1.5 font-normal">
                          <ColorDot color={tag.color} />
                          {tag.name}
                        </Label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PopoverContent>
          </Popover>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </FieldRow>
  );
}
