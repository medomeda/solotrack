"use client";

import { type RefObject, useId, useRef, useState } from "react";

import { ArrowLeft, CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { PublicQuizCapture } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

import { ChoiceField, FIELD_CLASS, FieldErrorText, TextField } from "./capture-fields";
import {
  type CaptureErrorKey,
  type CaptureErrors,
  type CaptureValues,
  type ContactPayload,
  captureCopyOf,
  emptyCaptureValues,
  fieldOrder,
  OTHER_CHOICE,
  validateCapture,
} from "./capture-validation";

type CaptureFormProps = {
  capture: PublicQuizCapture;
  isSubmitting: boolean;
  /** Erreur d'envoi (serveur ou réseau) ; les saisies restent en place. */
  submitError: string | null;
  theme: BrandTheme;
  /** Titre focalisé à l'arrivée sur l'écran (capture avant le résultat : l'écran entier). */
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onSubmit: (contact: ContactPayload, website: string) => void;
  /** « Précédent » (capture avant le résultat). */
  onBack?: () => void;
  /** « Non merci » (capture facultative après le résultat). */
  onDismiss?: () => void;
};

const STANDARD_FIELDS = [
  { key: "firstName", label: "Prénom", autoComplete: "given-name", maxLength: 100 },
  { key: "lastName", label: "Nom", autoComplete: "family-name", maxLength: 100 },
] as const;

/**
 * Formulaire de capture, configuré par le quiz (ADR 005) : e-mail toujours demandé ; prénom, nom, téléphone masqués,
 * facultatifs ou obligatoires ; champs complémentaires ; consentement marketing DISTINCT, facultatif et non coché ;
 * « Comment nous avez-vous connu ? » si activée. Avant le résultat : écran à part entière (titre de niveau 1) ;
 * après : section sous le résultat (titre de niveau 2). Un champ piège invisible (`website`) freine les robots.
 */
export function CaptureForm({
  capture,
  isSubmitting,
  submitError,
  theme,
  headingRef,
  onSubmit,
  onBack,
  onDismiss,
}: CaptureFormProps) {
  const id = useId();
  const copy = captureCopyOf(capture.mode);
  const isBefore = capture.mode === "before_result";
  const fieldRefs = useRef(new Map<CaptureErrorKey, HTMLElement>());
  const [values, setValues] = useState<CaptureValues>(emptyCaptureValues);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<CaptureErrors>({});
  const { heardFrom } = capture;

  const refOf = (key: CaptureErrorKey) => (element: HTMLElement | null) => {
    if (element) fieldRefs.current.set(key, element);
    else fieldRefs.current.delete(key);
  };

  function clearError(key: CaptureErrorKey) {
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function update<K extends Exclude<keyof CaptureValues, "extra">>(key: K, value: CaptureValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (key === "email" || key === "firstName" || key === "lastName" || key === "phone") clearError(key);
    if (key === "heardFromChoice") clearError("heardFrom");
    if (key === "heardFromOther") clearError("heardFromOther");
  }

  function updateExtra(fieldId: string, value: string) {
    setValues((current) => ({ ...current, extra: { ...current.extra, [fieldId]: value } }));
    clearError(`extra:${fieldId}`);
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    const outcome = validateCapture(values, capture);
    if (!outcome.ok) {
      setErrors(outcome.errors);
      // Focus sur le premier champ en erreur (design system §9)
      const first = fieldOrder(capture).find((key) => outcome.errors[key]);
      if (first) fieldRefs.current.get(first)?.focus();
      return;
    }
    setErrors({});
    onSubmit(outcome.contact, website);
  }

  const HeadingTag = isBefore ? "h1" : "h2";
  const intro = capture.text || copy.intro;

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-labelledby={`${id}-titre`}
      aria-busy={isSubmitting}
      className={cn("space-y-6", !isBefore && "border-t pt-8")}
    >
      <div className="space-y-3">
        <HeadingTag
          id={`${id}-titre`}
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className={cn(
            "font-heading font-semibold outline-none",
            isBefore ? "text-2xl leading-8 sm:text-3xl sm:leading-9" : "text-xl leading-7 sm:text-2xl sm:leading-8",
          )}
        >
          {copy.heading}
        </HeadingTag>
        {intro ? <p className="whitespace-pre-line text-base text-muted-foreground leading-6">{intro}</p> : null}
      </div>

      <div className="space-y-5">
        {STANDARD_FIELDS.map((field) =>
          capture.fields[field.key] === "hidden" ? null : (
            <TextField
              key={field.key}
              id={`${id}-${field.key}`}
              name={field.key}
              label={field.label}
              isOptional={capture.fields[field.key] === "optional"}
              autoComplete={field.autoComplete}
              maxLength={field.maxLength}
              value={values[field.key]}
              error={errors[field.key]}
              inputRef={refOf(field.key)}
              onChange={(value) => update(field.key, value)}
            />
          ),
        )}

        <TextField
          id={`${id}-email`}
          name="email"
          label="Adresse e-mail"
          isOptional={false}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          value={values.email}
          error={errors.email}
          inputRef={refOf("email")}
          onChange={(value) => update("email", value)}
        />

        {capture.fields.phone === "hidden" ? null : (
          <TextField
            id={`${id}-phone`}
            name="phone"
            label="Téléphone"
            isOptional={capture.fields.phone === "optional"}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={40}
            value={values.phone}
            error={errors.phone}
            inputRef={refOf("phone")}
            onChange={(value) => update("phone", value)}
          />
        )}

        {capture.extraFields.map((field) =>
          field.type === "choice" ? (
            <ChoiceField
              key={field.id}
              id={`${id}-extra-${field.id}`}
              label={field.label}
              isOptional={!field.required}
              value={values.extra[field.id] ?? ""}
              options={field.options.map((option) => ({ value: option, label: option }))}
              error={errors[`extra:${field.id}`]}
              triggerRef={refOf(`extra:${field.id}`)}
              onChange={(value) => updateExtra(field.id, value)}
            />
          ) : (
            <TextField
              key={field.id}
              id={`${id}-extra-${field.id}`}
              label={field.label}
              isOptional={!field.required}
              maxLength={300}
              value={values.extra[field.id] ?? ""}
              error={errors[`extra:${field.id}`]}
              inputRef={refOf(`extra:${field.id}`)}
              onChange={(value) => updateExtra(field.id, value)}
            />
          ),
        )}

        {heardFrom.enabled ? (
          <div className="space-y-2">
            <ChoiceField
              id={`${id}-connu`}
              label="Comment nous avez-vous connu ?"
              isOptional
              value={values.heardFromChoice}
              options={[
                ...heardFrom.options.map((option) => ({ value: option, label: option })),
                ...(heardFrom.allowOther ? [{ value: OTHER_CHOICE, label: "Autre" }] : []),
              ]}
              error={errors.heardFrom}
              triggerRef={refOf("heardFrom")}
              onChange={(value) => update("heardFromChoice", value)}
            />
            {values.heardFromChoice === OTHER_CHOICE ? (
              <>
                <Label htmlFor={`${id}-autre`} className="sr-only">
                  Précisez comment vous nous avez connu
                </Label>
                <Input
                  ref={refOf("heardFromOther")}
                  id={`${id}-autre`}
                  name="heardFromOther"
                  placeholder="Précisez"
                  maxLength={100}
                  value={values.heardFromOther}
                  aria-invalid={errors.heardFromOther ? true : undefined}
                  aria-describedby={errors.heardFromOther ? `${id}-autre-erreur` : undefined}
                  onChange={(event) => update("heardFromOther", event.target.value)}
                  className={FIELD_CLASS}
                />
                <FieldErrorText id={`${id}-autre-erreur`} message={errors.heardFromOther} />
              </>
            ) : null}
          </div>
        ) : null}

        {capture.consentLabel ? (
          <div className="flex items-start gap-3 rounded-lg border px-4 py-3">
            <Checkbox
              id={`${id}-consentement`}
              checked={values.consent}
              onCheckedChange={(checked) => update("consent", checked === true)}
              className="mt-0.5 size-5 cursor-pointer"
            />
            <Label
              htmlFor={`${id}-consentement`}
              className="block cursor-pointer whitespace-pre-line font-normal text-sm leading-5"
            >
              {capture.consentLabel}
              <span className="mt-1 block text-muted-foreground text-xs">{copy.consentHint}</span>
            </Label>
          </div>
        ) : null}

        {/* Champ piège : invisible et hors de la navigation clavier ; un humain le laisse vide */}
        <div aria-hidden className="absolute -left-[9999px] size-px overflow-hidden">
          <label htmlFor={`${id}-site`}>Ne pas remplir ce champ</label>
          <input
            id={`${id}-site`}
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>
      </div>

      {submitError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-error/30 bg-error-subtle px-4 py-3 text-error text-sm"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <p>
            {submitError} {isBefore ? "Vos réponses sont conservées." : "Vos saisies sont conservées."}
          </p>
        </div>
      ) : null}

      <div
        className={cn(
          "flex flex-col-reverse gap-3 sm:flex-row sm:items-center",
          onBack || onDismiss ? "sm:justify-between" : "sm:justify-end",
        )}
      >
        {onBack ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 cursor-pointer px-3 text-base"
            disabled={isSubmitting}
            onClick={onBack}
          >
            <ArrowLeft aria-hidden />
            Précédent
          </Button>
        ) : null}
        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 cursor-pointer px-3 text-base"
            disabled={isSubmitting}
            onClick={onDismiss}
          >
            Non merci
          </Button>
        ) : null}
        <Button type="submit" className={cn("h-12 cursor-pointer px-5 text-base", theme.solid)} disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          {isSubmitting ? copy.submittingLabel : copy.submitLabel}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {isSubmitting ? copy.submittingLabel : ""}
      </p>
    </form>
  );
}
