"use client";

import { type ReactNode, useState, useTransition } from "react";

import { toast } from "sonner";

import { Panel } from "@/components/panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTACT_TYPES, type ContactType } from "@/db/constants";
import { CONTACT_TYPE_LABELS, describeAcquisition } from "@/lib/labels";
import { changeContactStageAction, updateContactAction } from "@/server/actions/contacts";
import type { ContactPatchInput } from "@/server/schemas/contacts";
import type { ContactDetail, StageOption } from "@/server/services/contact-types";

import { FieldRow } from "./field-row";
import { InlineField, type SaveOutcome } from "./inline-field";

type ContactInfoProps = {
  initialContact: ContactDetail;
  stages: StageOption[];
  isReadOnly: boolean;
  /** Panneaux suivants de la colonne latérale (Étiquettes, Mémo). */
  children?: ReactNode;
};

/** Colonne latérale de la fiche : « Coordonnées » et « Suivi » (Étape, Type, Score, Origine), puis les panneaux fournis. */
export function ContactInfo({ initialContact, stages, isReadOnly, children }: ContactInfoProps) {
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
    <div className="space-y-8">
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
          <FieldRow label="Étape" htmlFor="contact-stage">
            {isReadOnly ? (
              <span id="contact-stage" className="flex h-8 items-center text-sm">
                {contact.stageName ?? "Aucune"}
              </span>
            ) : (
              <Select value={contact.pipelineStageId ?? ""} onValueChange={changeStage} disabled={isPending}>
                <SelectTrigger id="contact-stage" className="w-full cursor-pointer">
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
                <SelectTrigger id="contact-type" className="w-full cursor-pointer">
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

          <FieldRow label="Origine">
            <span className="flex h-8 items-center text-sm">{contact.sourceName ?? "Non renseignée"}</span>
          </FieldRow>

          {/* Canal d'arrivée : calculé à la capture, figé, jamais modifiable ici */}
          <FieldRow label="Canal">
            <span className="block min-h-8 py-1.5 text-sm">
              <span>{describeAcquisition(contact.acquisition)}</span>
              {contact.acquisition ? null : (
                <span className="block text-muted-foreground text-xs">
                  Contact importé, saisi à la main ou arrivé avant le suivi des canaux.
                </span>
              )}
            </span>
          </FieldRow>
        </div>
      </Panel>

      {children}
    </div>
  );
}
