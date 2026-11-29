"use client";

import { type RefObject, useId, useRef, useState } from "react";

import { ArrowLeft, CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { PublicQuizContent } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

import { type CaptureValues, OTHER_CHOICE, validateCapture } from "./capture-validation";

type CaptureFormProps = {
  capture: PublicQuizContent["capture"];
  isSubmitting: boolean;
  /** Erreur d'envoi (serveur ou réseau) ; les saisies restent en place. */
  submitError: string | null;
  theme: BrandTheme;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onSubmit: (values: {
    email: string;
    firstName?: string;
    consent: boolean;
    heardFrom?: string;
    website: string;
  }) => void;
  onBack: () => void;
};

const FIELD_CLASS = "h-12 rounded-lg px-3 text-base md:text-base";

/**
 * Écran de capture : prénom (facultatif), e-mail (obligatoire), consentement marketing DISTINCT, facultatif et non
 * coché, « Comment nous avez-vous connu ? » si activée. Un champ piège invisible (`website`) freine les robots.
 */
export function CaptureForm({
  capture,
  isSubmitting,
  submitError,
  theme,
  headingRef,
  onSubmit,
  onBack,
}: CaptureFormProps) {
  const id = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<CaptureValues>({
    firstName: "",
    email: "",
    consent: false,
    heardFromChoice: "",
    heardFromOther: "",
  });
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof CaptureValues, string>>>({});
  const heardFrom = capture.heardFrom;

  function update<K extends keyof CaptureValues>(key: K, value: CaptureValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    const outcome = validateCapture(values, heardFrom);
    if (!outcome.ok) {
      setErrors(outcome.errors);
      // Focus sur le premier champ en erreur (design system §9)
      if (outcome.errors.firstName) firstNameRef.current?.focus();
      else if (outcome.errors.email) emailRef.current?.focus();
      else if (outcome.errors.heardFromOther) otherRef.current?.focus();
      return;
    }
    setErrors({});
    onSubmit({ ...outcome.data, website });
  }

  const errorIdOf = (key: keyof CaptureValues) => `${id}-${key}-erreur`;

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6" aria-busy={isSubmitting}>
      <div className="space-y-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-heading font-semibold text-2xl leading-8 outline-none sm:text-3xl sm:leading-9"
        >
          Dernière étape avant votre profil
        </h1>
        {capture.text ? (
          <p className="whitespace-pre-line text-base text-muted-foreground leading-6">{capture.text}</p>
        ) : null}
      </div>

      <div className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor={`${id}-prenom`} className="flex items-baseline justify-between text-sm">
            Prénom
            <span className="font-normal text-muted-foreground text-xs">facultatif</span>
          </Label>
          <Input
            ref={firstNameRef}
            id={`${id}-prenom`}
            name="firstName"
            autoComplete="given-name"
            maxLength={100}
            value={values.firstName}
            aria-invalid={errors.firstName ? true : undefined}
            aria-describedby={errors.firstName ? errorIdOf("firstName") : undefined}
            onChange={(event) => update("firstName", event.target.value)}
            className={FIELD_CLASS}
          />
          <FieldErrorText id={errorIdOf("firstName")} message={errors.firstName} />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${id}-email`} className="text-sm">
            Adresse e-mail
          </Label>
          <Input
            ref={emailRef}
            id={`${id}-email`}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
            value={values.email}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? errorIdOf("email") : undefined}
            onChange={(event) => update("email", event.target.value)}
            className={FIELD_CLASS}
          />
          <FieldErrorText id={errorIdOf("email")} message={errors.email} />
        </div>

        {heardFrom.enabled ? (
          <div className="space-y-2">
            <Label
              id={`${id}-connu-label`}
              htmlFor={`${id}-connu`}
              className="flex items-baseline justify-between text-sm"
            >
              Comment nous avez-vous connu ?
              <span className="font-normal text-muted-foreground text-xs">facultatif</span>
            </Label>
            <Select value={values.heardFromChoice} onValueChange={(value) => update("heardFromChoice", value)}>
              <SelectTrigger
                id={`${id}-connu`}
                aria-labelledby={`${id}-connu-label`}
                className="h-12! w-full cursor-pointer rounded-lg px-3 text-base"
              >
                <SelectValue placeholder="Choisissez une réponse" />
              </SelectTrigger>
              <SelectContent position="popper">
                {heardFrom.options.map((option) => (
                  <SelectItem key={option} value={option} className="min-h-11 cursor-pointer text-base">
                    {option}
                  </SelectItem>
                ))}
                {heardFrom.allowOther ? (
                  <SelectItem value={OTHER_CHOICE} className="min-h-11 cursor-pointer text-base">
                    Autre
                  </SelectItem>
                ) : null}
              </SelectContent>
            </Select>
            {values.heardFromChoice === OTHER_CHOICE ? (
              <>
                <Label htmlFor={`${id}-autre`} className="sr-only">
                  Précisez comment vous nous avez connu
                </Label>
                <Input
                  ref={otherRef}
                  id={`${id}-autre`}
                  name="heardFromOther"
                  placeholder="Précisez"
                  maxLength={100}
                  value={values.heardFromOther}
                  aria-invalid={errors.heardFromOther ? true : undefined}
                  aria-describedby={errors.heardFromOther ? errorIdOf("heardFromOther") : undefined}
                  onChange={(event) => update("heardFromOther", event.target.value)}
                  className={FIELD_CLASS}
                />
                <FieldErrorText id={errorIdOf("heardFromOther")} message={errors.heardFromOther} />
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
              <span className="mt-1 block text-muted-foreground text-xs">
                Facultatif : sans cette case, vous recevez tout de même votre profil.
              </span>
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
          <p>{submitError} Vos réponses sont conservées.</p>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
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
        <Button type="submit" className={cn("h-12 cursor-pointer px-5 text-base", theme.solid)} disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          {isSubmitting ? "Analyse de vos réponses…" : "Découvrir mon profil"}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {isSubmitting ? "Analyse de vos réponses en cours" : ""}
      </p>
    </form>
  );
}

function FieldErrorText({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="text-destructive text-sm">
      {message}
    </p>
  );
}
