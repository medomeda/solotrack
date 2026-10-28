"use client";

import { type ReactNode, useState, useTransition } from "react";

import { toast } from "sonner";

import { Panel } from "@/components/panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTACT_TYPES, type ContactType } from "@/db/constants";
import { formatDate } from "@/lib/contact-format";
import { CONTACT_TYPE_LABELS } from "@/lib/labels";
import { changeContactStageAction, updateContactAction } from "@/server/actions/contacts";
import type { ContactPatchInput } from "@/server/schemas/contacts";
import type { ContactDetail, StageOption } from "@/server/services/contact-types";

import { FieldRow } from "./field-row";
import { InlineField, type SaveOutcome } from "./inline-field";

type ContactInfoProps = {
  initialContact: ContactDetail;
  stages: StageOption[];
  isReadOnly: boolean;
  /** Étiquettes du contact, rendues dans le panneau « Suivi ». */
  tagsSlot: ReactNode;
};

/** Panneaux « Coordonnées » puis « Suivi » (Type, Étape, Score, Étiquettes, Origine) de la fiche. */
export function ContactInfo({ initialContact, stages, isReadOnly, tagsSlot }: ContactInfoProps) {
  const [contact, setContact] = useState(initialContact);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function savePatch(patch: ContactPatchInput): Promise<SaveOutcome> {
    const result = await updateContactAction({ id: contact.id, patch });
    if (result.success) {
      setContact(result.data);
      return { ok: true };
    }
    return { ok: false, message: result.error, existingContactId: result.details?.existingContactId };
  }

  function changeType(type: ContactType) {
    setMenuError(null);
    startTransition(async () => {
      const outcome = await savePatch({ type });
      if (outcome.ok) toast.success("Type mis à jour");
      else setMenuError(outcome.message);
    });
  }

  function changeStage(pipelineStageId: string) {
    setMenuError(null);
    startTransition(async () => {
      const result = await changeContactStageAction({ id: contact.id, pipelineStageId });
      if (result.success) {
        setContact((current) => ({
          ...current,
          pipelineStageId: result.data.pipelineStageId,
          stageName: result.data.stageName,
        }));
        toast.success("Étape mise à jour");
      } else {
        setMenuError(result.error);
      }
    });
  }

  return (
    <div className="space-y-10">
      <Panel title="Coordonnées" description="Cliquez sur une valeur pour la modifier">
        <div className="space-y-3">
          <InlineField
            id="contact-email"
            label="E-mail"
            field="email"
            inputType="email"
            value={contact.email}
            isReadOnly={isReadOnly}
            onSave={savePatch}
          />
          <InlineField
            id="contact-first-name"
            label="Prénom"
            field="firstName"
            value={contact.firstName ?? ""}
            isReadOnly={isReadOnly}
            onSave={savePatch}
          />
          <InlineField
            id="contact-last-name"
            label="Nom"
            field="lastName"
            value={contact.lastName ?? ""}
            isReadOnly={isReadOnly}
            onSave={savePatch}
          />
          <InlineField
            id="contact-phone"
            label="Téléphone"
            field="phone"
            inputType="tel"
            value={contact.phone ?? ""}
            isReadOnly={isReadOnly}
            onSave={savePatch}
          />
        </div>
      </Panel>

      <Panel title="Suivi" description="Où en est ce contact dans votre Parcours">
        <div className="space-y-3">
          <FieldRow label="Type" htmlFor="contact-type">
            {isReadOnly ? (
              <span id="contact-type" className="flex h-8 items-center text-sm">
                {CONTACT_TYPE_LABELS[contact.type]}
              </span>
            ) : (
              <Select
                value={contact.type}
                onValueChange={(value) => changeType(value as ContactType)}
                disabled={isPending}
              >
                <SelectTrigger id="contact-type" className="w-full cursor-pointer sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTACT_TYPES.map((type) => (
                    <SelectItem key={type} value={type} className="cursor-pointer">
                      {CONTACT_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FieldRow>

          <FieldRow label="Étape" htmlFor="contact-stage">
            {isReadOnly ? (
              <span id="contact-stage" className="flex h-8 items-center text-sm">
                {contact.stageName ?? "Aucune"}
              </span>
            ) : (
              <Select value={contact.pipelineStageId ?? ""} onValueChange={changeStage} disabled={isPending}>
                <SelectTrigger id="contact-stage" className="w-full cursor-pointer sm:w-56">
                  <SelectValue placeholder="Aucune étape" />
                </SelectTrigger>
                <SelectContent>
                  {stages.map((stage) => (
                    <SelectItem key={stage.id} value={stage.id} className="cursor-pointer">
                      {stage.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FieldRow>

          {menuError ? (
            <p role="alert" className="text-destructive text-sm">
              {menuError}
            </p>
          ) : null}

          <InlineField
            id="contact-lead-score"
            label="Score"
            field="leadScore"
            inputType="number"
            value={String(contact.leadScore)}
            isReadOnly={isReadOnly}
            onSave={savePatch}
          />

          {tagsSlot}

          <FieldRow label="Origine">
            <span className="flex h-8 items-center text-sm">{contact.sourceName ?? "Non renseignée"}</span>
          </FieldRow>

          <FieldRow label="Créé le">
            <span className="flex h-8 items-center text-sm">{formatDate(contact.createdAt)}</span>
          </FieldRow>
        </div>
      </Panel>
    </div>
  );
}
