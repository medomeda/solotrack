"use client";

import { Lock, Plus, Trash2, X } from "lucide-react";

import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PublishIssue } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import {
  QUIZ_CAPTURE_MODES,
  QUIZ_FIELD_MODES,
  QUIZ_MAX_CHOICE_OPTIONS,
  QUIZ_MAX_EXTRA_FIELDS,
  QUIZ_MAX_HEARD_FROM_OPTIONS,
  type QuizCapture,
  type QuizCaptureMode,
  type QuizContent,
  type QuizExtraField,
  type QuizFieldMode,
} from "@/server/schemas/quiz-content";

import { captureTextForMode, focusIds, ICON_BUTTON_CLASS, SMALL_BUTTON_CLASS } from "./builder-ui";

type StepCaptureProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
};

export const CAPTURE_MODE_LABELS: Record<QuizCaptureMode, { title: string; effect: string }> = {
  before_result: {
    title: "Avant le résultat",
    effect:
      "La répondante laisse son e-mail pour découvrir son profil. Chaque participation terminée crée ou complète un contact.",
  },
  after_result_optional: {
    title: "Après le résultat, facultatif",
    effect:
      "Le résultat complet s'affiche tout de suite, le formulaire est proposé dessous avec « Non merci ». Sans coordonnées, la participation est comptée mais aucun contact n'est créé.",
  },
  after_result_required: {
    title: "Après le résultat, pour débloquer la suite",
    effect:
      "Le titre et le texte du résultat s'affichent tout de suite ; forces, axes de progrès, recommandations et appel à l'action apparaissent après l'envoi du formulaire.",
  },
};

const FIELD_MODE_LABELS: Record<QuizFieldMode, string> = {
  hidden: "Masqué",
  optional: "Facultatif",
  required: "Obligatoire",
};

const CONTACT_FIELDS = [
  { key: "firstName", label: "Prénom" },
  { key: "lastName", label: "Nom" },
  { key: "phone", label: "Téléphone" },
] as const;

/** Étape 5 : moment de la capture, champs demandés, champs complémentaires, consentement, « connu par ». */
export function StepCapture({ content, update, isReadOnly, issues }: StepCaptureProps) {
  const { capture } = content;
  const heardFrom = capture.heardFrom;

  function patchCapture(change: Partial<QuizCapture>) {
    update((current) => ({ ...current, capture: { ...current.capture, ...change } }));
  }

  function patchHeardFrom(change: Partial<QuizCapture["heardFrom"]>) {
    update((current) => ({
      ...current,
      capture: { ...current.capture, heardFrom: { ...current.capture.heardFrom, ...change } },
    }));
  }

  function setFieldMode(key: keyof QuizCapture["fields"], mode: QuizFieldMode) {
    update((current) => ({
      ...current,
      capture: { ...current.capture, fields: { ...current.capture.fields, [key]: mode } },
    }));
  }

  function setExtraFields(change: (fields: QuizExtraField[]) => QuizExtraField[]) {
    update((current) => ({
      ...current,
      capture: { ...current.capture, extraFields: change(current.capture.extraFields) },
    }));
  }

  function patchExtraField(fieldId: string, change: (field: QuizExtraField) => QuizExtraField) {
    setExtraFields((fields) => fields.map((field) => (field.id === fieldId ? change(field) : field)));
  }

  function addExtraField() {
    const id = crypto.randomUUID();
    setExtraFields((fields) => [...fields, { id, label: "", required: false, type: "text" }]);
    requestAnimationFrame(() => document.getElementById(focusIds.extraFieldLabel(id))?.focus());
  }

  const consentIssue = issues.find((issue) => issue.code === "CONSENT_LABEL_EMPTY");
  const heardFromIssue = issues.find((issue) => issue.code === "HEARD_FROM_NO_OPTION");
  const isBefore = capture.mode === "before_result";

  return (
    <div className="space-y-10">
      <Panel title="Moment de la capture" description="Quand la répondante est invitée à laisser ses coordonnées">
        <RadioGroup
          value={capture.mode}
          onValueChange={(value) => {
            const mode = QUIZ_CAPTURE_MODES.find((candidate) => candidate === value);
            if (!mode) return;
            patchCapture({ mode, text: captureTextForMode(capture.text, mode) });
          }}
          disabled={isReadOnly}
          aria-label="Moment de la capture"
          className="gap-2"
        >
          {QUIZ_CAPTURE_MODES.map((mode) => {
            const id = `capture-mode-${mode}`;
            const isChecked = capture.mode === mode;
            return (
              <Label
                key={mode}
                htmlFor={id}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors hover:bg-muted/60",
                  isChecked && "border-primary bg-accent hover:bg-accent",
                  isReadOnly && "cursor-default",
                )}
              >
                <RadioGroupItem id={id} value={mode} className="mt-0.5 cursor-pointer" />
                <span className="min-w-0 space-y-0.5">
                  <span className="block font-medium text-sm">
                    {CAPTURE_MODE_LABELS[mode].title}
                    {mode === "before_result" ? (
                      <span className="font-normal text-muted-foreground"> (par défaut)</span>
                    ) : null}
                  </span>
                  <span className="block text-muted-foreground text-xs leading-5">
                    {CAPTURE_MODE_LABELS[mode].effect}
                  </span>
                </span>
              </Label>
            );
          })}
        </RadioGroup>
      </Panel>

      <Panel title="Informations demandées" description="Elles complètent la fiche du contact sans rien écraser">
        <ul className="divide-y border-y">
          <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <span className="font-medium text-sm">E-mail</span>
            <span className="flex h-11 items-center gap-1.5 text-muted-foreground text-sm sm:h-8">
              <Lock className="size-3.5" strokeWidth={1.75} aria-hidden />
              Toujours demandé, obligatoire
            </span>
          </li>
          {CONTACT_FIELDS.map((field) => (
            <li key={field.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <span id={`capture-field-${field.key}`} className="font-medium text-sm">
                {field.label}
              </span>
              <div className="inline-flex items-center rounded-md bg-muted p-0.5">
                <ToggleGroup
                  type="single"
                  spacing={0}
                  value={capture.fields[field.key]}
                  disabled={isReadOnly}
                  onValueChange={(value) => {
                    const mode = QUIZ_FIELD_MODES.find((candidate) => candidate === value);
                    if (mode) setFieldMode(field.key, mode);
                  }}
                  aria-labelledby={`capture-field-${field.key}`}
                  className="gap-0.5"
                >
                  {QUIZ_FIELD_MODES.map((mode) => (
                    <ToggleGroupItem
                      key={mode}
                      value={mode}
                      aria-label={`${field.label} : ${FIELD_MODE_LABELS[mode].toLowerCase()}`}
                      className="h-10 cursor-pointer px-3 text-xs data-[state=on]:bg-card data-[state=on]:ring-1 data-[state=on]:ring-border sm:h-7"
                    >
                      {FIELD_MODE_LABELS[mode]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        title="Champs complémentaires"
        description={`${capture.extraFields.length} sur ${QUIZ_MAX_EXTRA_FIELDS} au plus. Les réponses figurent dans l'Activité du contact, nulle part ailleurs.`}
      >
        <div className="space-y-3">
          {capture.extraFields.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun champ complémentaire. Exemple : « Votre activité » (texte court) ou « Votre chiffre d'affaires »
              (liste de choix).
            </p>
          ) : null}
          <ol className="space-y-3">
            {capture.extraFields.map((field, index) => (
              <ExtraFieldEditor
                key={field.id}
                field={field}
                number={index + 1}
                isReadOnly={isReadOnly}
                issues={issues.filter((issue) => issue.extraFieldId === field.id)}
                onChange={(change) => patchExtraField(field.id, change)}
                onRemove={() => setExtraFields((fields) => fields.filter((candidate) => candidate.id !== field.id))}
              />
            ))}
          </ol>
          {!isReadOnly && capture.extraFields.length < QUIZ_MAX_EXTRA_FIELDS ? (
            <Button type="button" variant="ghost" size="sm" className={SMALL_BUTTON_CLASS} onClick={addExtraField}>
              <Plus />
              Ajouter un champ
            </Button>
          ) : null}
        </div>
      </Panel>

      <Panel title="Texte et consentement" description="Affichés avec le formulaire">
        <div className="space-y-6">
          <div className="grid gap-1.5">
            <Label htmlFor="capture-text">Texte d'invitation</Label>
            <Textarea
              id="capture-text"
              value={capture.text}
              onChange={(event) => patchCapture({ text: event.target.value })}
              maxLength={600}
              rows={3}
              disabled={isReadOnly}
              className="md:text-sm"
            />
            <p className="text-muted-foreground text-xs">
              {isBefore
                ? "Affiché avant le résultat, au-dessus du formulaire."
                : "Affiché sous le résultat, au-dessus du formulaire. Ex. « Recevez la suite de votre profil et nos conseils. »"}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={focusIds.consent}>Libellé du consentement marketing</Label>
            <Textarea
              id={focusIds.consent}
              value={capture.consentLabel}
              onChange={(event) => patchCapture({ consentLabel: event.target.value })}
              maxLength={400}
              rows={3}
              disabled={isReadOnly}
              aria-invalid={consentIssue ? true : undefined}
              aria-describedby="capture-consent-hint"
              className="md:text-sm"
            />
            <p
              id="capture-consent-hint"
              className={consentIssue ? "text-destructive text-xs" : "text-muted-foreground text-xs"}
            >
              {consentIssue
                ? consentIssue.message
                : "Case distincte, facultative et décochée à l'ouverture. Chaque modification publiée crée une nouvelle version du texte, tracée avec le consentement. Ne promettez pas l'envoi du résultat par e-mail."}
            </p>
          </div>
        </div>
      </Panel>

      <Panel title="« Comment nous avez-vous connu ? »" description="Question facultative, posée avec le formulaire">
        <div className="space-y-5">
          <div className="flex items-start gap-2">
            <Checkbox
              id={focusIds.heardFrom}
              checked={heardFrom.enabled}
              disabled={isReadOnly}
              onCheckedChange={(checked) => patchHeardFrom({ enabled: checked === true })}
              className="mt-0.5 cursor-pointer"
            />
            <Label htmlFor={focusIds.heardFrom} className="cursor-pointer font-normal text-sm leading-5">
              Poser la question aux répondantes
            </Label>
          </div>

          {heardFrom.enabled ? (
            <fieldset className="space-y-3">
              <legend className="mb-2 font-medium text-sm">Choix proposés</legend>
              <ul className="space-y-2">
                {heardFrom.options.map((option, index) => (
                  // L'ordre des choix ne change qu'à l'ajout et à la suppression : l'index suffit comme clé
                  // biome-ignore lint/suspicious/noArrayIndexKey: les choix n'ont pas d'identifiant
                  <li key={index} className="flex items-center gap-2">
                    <Input
                      aria-label={`Choix ${index + 1}`}
                      value={option}
                      onChange={(event) =>
                        patchHeardFrom({
                          options: heardFrom.options.map((candidate, position) =>
                            position === index ? event.target.value : candidate,
                          ),
                        })
                      }
                      maxLength={60}
                      disabled={isReadOnly}
                      className="h-11 max-w-sm sm:h-8 md:text-sm"
                    />
                    {!isReadOnly ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={ICON_BUTTON_CLASS}
                        aria-label={`Supprimer le choix ${index + 1}`}
                        onClick={() =>
                          patchHeardFrom({ options: heardFrom.options.filter((_, position) => position !== index) })
                        }
                      >
                        <X />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {!isReadOnly && heardFrom.options.length < QUIZ_MAX_HEARD_FROM_OPTIONS ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={SMALL_BUTTON_CLASS}
                  onClick={() => patchHeardFrom({ options: [...heardFrom.options, ""] })}
                >
                  <Plus />
                  Ajouter un choix
                </Button>
              ) : null}
              {heardFromIssue ? <p className="text-destructive text-xs">{heardFromIssue.message}</p> : null}
              <div className="flex items-start gap-2 pt-1">
                <Checkbox
                  id="heard-from-other"
                  checked={heardFrom.allowOther}
                  disabled={isReadOnly}
                  onCheckedChange={(checked) => patchHeardFrom({ allowOther: checked === true })}
                  className="mt-0.5 cursor-pointer"
                />
                <Label htmlFor="heard-from-other" className="cursor-pointer font-normal text-sm leading-5">
                  Proposer « Autre » avec une réponse libre
                </Label>
              </div>
            </fieldset>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}

type ExtraFieldEditorProps = {
  field: QuizExtraField;
  number: number;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
  onChange: (change: (field: QuizExtraField) => QuizExtraField) => void;
  onRemove: () => void;
};

/** Un champ complémentaire : libellé, type (texte court ou liste de choix), obligatoire, choix de la liste. */
function ExtraFieldEditor({ field, number, isReadOnly, issues, onChange, onRemove }: ExtraFieldEditorProps) {
  const labelId = focusIds.extraFieldLabel(field.id);
  const requiredId = `extra-field-required-${field.id}`;
  const isLabelMissing = issues.some((issue) => issue.code === "EXTRA_FIELD_LABEL_EMPTY");

  function setType(type: QuizExtraField["type"]) {
    onChange((current) => {
      if (current.type === type) return current;
      const base = { id: current.id, label: current.label, required: current.required };
      // Une liste naît avec deux choix vides : le minimum exigé à la publication
      return type === "choice" ? { ...base, type: "choice", options: ["", ""] } : { ...base, type: "text" };
    });
  }

  function setOptions(change: (options: string[]) => string[]) {
    onChange((current) => (current.type === "choice" ? { ...current, options: change(current.options) } : current));
  }

  return (
    <li className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-sm">Champ {number}</span>
        {!isReadOnly ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(ICON_BUTTON_CLASS, "text-muted-foreground hover:text-destructive")}
            aria-label={`Supprimer le champ complémentaire ${number}`}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <div className="grid gap-1.5">
          <Label htmlFor={labelId} className="font-normal">
            Libellé
          </Label>
          <Input
            id={labelId}
            value={field.label}
            onChange={(event) => onChange((current) => ({ ...current, label: event.target.value }))}
            maxLength={120}
            disabled={isReadOnly}
            placeholder="Ex. Votre activité"
            autoComplete="off"
            aria-invalid={isLabelMissing ? true : undefined}
            className="h-11 scroll-mt-24 sm:h-8 md:text-sm"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`extra-field-type-${field.id}`} className="font-normal">
            Type de réponse
          </Label>
          <Select
            value={field.type}
            disabled={isReadOnly}
            onValueChange={(value) => setType(value === "choice" ? "choice" : "text")}
          >
            <SelectTrigger id={`extra-field-type-${field.id}`} className="h-11 w-full cursor-pointer sm:h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text" className="cursor-pointer">
                Texte court
              </SelectItem>
              <SelectItem value="choice" className="cursor-pointer">
                Liste de choix
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id={requiredId}
          checked={field.required}
          disabled={isReadOnly}
          onCheckedChange={(checked) => onChange((current) => ({ ...current, required: checked === true }))}
          className="cursor-pointer"
        />
        <Label htmlFor={requiredId} className="min-h-11 cursor-pointer font-normal text-sm sm:min-h-0">
          Réponse obligatoire
        </Label>
      </div>

      {field.type === "choice" ? (
        <fieldset
          id={focusIds.extraFieldOptions(field.id)}
          tabIndex={-1}
          className="scroll-mt-24 space-y-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <legend className="mb-1 text-sm">
            Choix proposés <span className="text-muted-foreground text-xs">(2 à {QUIZ_MAX_CHOICE_OPTIONS})</span>
          </legend>
          <ul className="space-y-2">
            {field.options.map((option, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: les choix n'ont pas d'identifiant
              <li key={index} className="flex items-center gap-2">
                <Input
                  aria-label={`Champ ${number}, choix ${index + 1}`}
                  value={option}
                  onChange={(event) =>
                    setOptions((options) =>
                      options.map((candidate, position) => (position === index ? event.target.value : candidate)),
                    )
                  }
                  maxLength={60}
                  disabled={isReadOnly}
                  className="h-11 max-w-sm sm:h-8 md:text-sm"
                />
                {!isReadOnly ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={ICON_BUTTON_CLASS}
                    aria-label={`Supprimer le choix ${index + 1} du champ ${number}`}
                    onClick={() => setOptions((options) => options.filter((_, position) => position !== index))}
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {!isReadOnly && field.options.length < QUIZ_MAX_CHOICE_OPTIONS ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={SMALL_BUTTON_CLASS}
              onClick={() => setOptions((options) => [...options, ""])}
            >
              <Plus />
              Ajouter un choix
            </Button>
          ) : null}
        </fieldset>
      ) : null}

      {issues.length > 0 ? (
        <ul className="space-y-1 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">
          {issues.map((issue) => (
            <li key={issue.code}>{issue.message}</li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
