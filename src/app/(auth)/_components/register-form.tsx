"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { HOME_PATH } from "@/lib/auth-redirect";

import { getSignupErrorMessage, UNEXPECTED_ERROR_MESSAGE } from "./auth-errors";

const formSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, { message: "Saisissez votre nom." })
      .max(100, { message: "100 caractères au maximum." }),
    email: z.email({ message: "Saisissez une adresse e-mail valide." }),
    password: z
      .string()
      .min(12, { message: "Le mot de passe doit contenir au moins 12 caractères." })
      .max(128, { message: "Le mot de passe doit contenir 128 caractères au maximum." }),
    confirmPassword: z.string().min(1, { message: "Confirmez votre mot de passe." }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Les mots de passe ne correspondent pas.",
    path: ["confirmPassword"],
  });

type RegisterValues = z.infer<typeof formSchema>;

export function RegisterForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<RegisterValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
  });
  const isSubmitting = form.formState.isSubmitting;

  async function onSubmit(values: RegisterValues) {
    setFormError(null);
    try {
      const { error } = await authClient.signUp.email({
        name: values.name,
        email: values.email,
        password: values.password,
      });
      if (error) {
        setFormError(getSignupErrorMessage(error));
        form.resetField("password");
        form.resetField("confirmPassword");
        return;
      }
      router.push(HOME_PATH);
      router.refresh();
    } catch {
      setFormError(UNEXPECTED_ERROR_MESSAGE);
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" aria-busy={isSubmitting}>
      {formError && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <FieldGroup className="gap-4">
        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <Field className="gap-1.5" data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="register-name">Nom</FieldLabel>
              <Input
                {...field}
                id="register-name"
                type="text"
                autoComplete="name"
                aria-invalid={fieldState.invalid}
                aria-describedby={fieldState.invalid ? "register-name-error" : undefined}
              />
              {fieldState.invalid && <FieldError id="register-name-error" errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="email"
          render={({ field, fieldState }) => (
            <Field className="gap-1.5" data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="register-email">Adresse e-mail</FieldLabel>
              <Input
                {...field}
                id="register-email"
                type="email"
                placeholder="vous@exemple.fr"
                autoComplete="email"
                aria-invalid={fieldState.invalid}
                aria-describedby={fieldState.invalid ? "register-email-error" : undefined}
              />
              {fieldState.invalid && <FieldError id="register-email-error" errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="password"
          render={({ field, fieldState }) => (
            <Field className="gap-1.5" data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="register-password">Mot de passe</FieldLabel>
              <Input
                {...field}
                id="register-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={fieldState.invalid}
                aria-describedby={fieldState.invalid ? "register-password-error" : "register-password-hint"}
              />
              <p id="register-password-hint" className="text-muted-foreground text-xs">
                12 caractères minimum.
              </p>
              {fieldState.invalid && <FieldError id="register-password-error" errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="confirmPassword"
          render={({ field, fieldState }) => (
            <Field className="gap-1.5" data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="register-confirm-password">Confirmer le mot de passe</FieldLabel>
              <Input
                {...field}
                id="register-confirm-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={fieldState.invalid}
                aria-describedby={fieldState.invalid ? "register-confirm-password-error" : undefined}
              />
              {fieldState.invalid && <FieldError id="register-confirm-password-error" errors={[fieldState.error]} />}
            </Field>
          )}
        />
      </FieldGroup>
      <Button className="w-full cursor-pointer" type="submit" disabled={isSubmitting}>
        {isSubmitting && <Spinner />}
        {isSubmitting ? "Création en cours…" : "Créer mon compte"}
      </Button>
    </form>
  );
}
