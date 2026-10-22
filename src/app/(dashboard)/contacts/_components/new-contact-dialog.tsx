"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { CONTACT_TYPES } from "@/db/constants";
import { CONTACT_TYPE_LABELS } from "@/lib/labels";
import { createContactAction } from "@/server/actions/contacts";
import { type CreateContactData, type CreateContactInput, createContactSchema } from "@/server/schemas/contacts";
import type { StageOption } from "@/server/services/contact-types";

type ServerError = { message: string; existingContactId?: string };

/** Bouton « Nouveau contact » et sa boîte de dialogue. À n'afficher que pour les rôles autorisés à écrire. */
export function NewContactDialog({
  stages,
  variant = "default",
}: {
  stages: StageOption[];
  variant?: "default" | "outline";
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [serverError, setServerError] = useState<ServerError | null>(null);
  const defaultStageId = stages[0]?.id ?? "";

  const form = useForm<CreateContactInput, unknown, CreateContactData>({
    resolver: zodResolver(createContactSchema),
    defaultValues: {
      email: "",
      firstName: "",
      lastName: "",
      phone: "",
      type: "prospect",
      pipelineStageId: defaultStageId,
    },
  });
  const { errors, isSubmitting } = form.formState;

  function handleOpenChange(next: boolean) {
    if (isSubmitting) return;
    setIsOpen(next);
    if (next) {
      form.reset();
      setServerError(null);
    }
  }

  async function onSubmit() {
    setServerError(null);
    // Les valeurs brutes sont envoyées : le serveur applique lui-même la même validation Zod
    const result = await createContactAction(form.getValues());
    if (result.success) {
      toast.success("Contact créé");
      setIsOpen(false);
      router.push(`/contacts/${result.data.id}`);
      return;
    }
    setServerError({
      message: result.code === "VALIDATION" ? "Données invalides. Vérifiez les champs du formulaire." : result.error,
      existingContactId: result.code === "DUPLICATE" ? result.details?.existingContactId : undefined,
    });
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant={variant} className="cursor-pointer">
          <Plus />
          Nouveau contact
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouveau contact</DialogTitle>
          <DialogDescription>Seule l'adresse e-mail est obligatoire.</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="new-contact-email">E-mail</Label>
            <Input
              id="new-contact-email"
              type="email"
              autoComplete="off"
              aria-required="true"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "new-contact-email-error" : undefined}
              {...form.register("email")}
            />
            <FieldError id="new-contact-email-error">{errors.email?.message}</FieldError>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-contact-first-name">Prénom</Label>
              <Input
                id="new-contact-first-name"
                autoComplete="off"
                aria-invalid={errors.firstName ? true : undefined}
                aria-describedby={errors.firstName ? "new-contact-first-name-error" : undefined}
                {...form.register("firstName")}
              />
              <FieldError id="new-contact-first-name-error">{errors.firstName?.message}</FieldError>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-contact-last-name">Nom</Label>
              <Input
                id="new-contact-last-name"
                autoComplete="off"
                aria-invalid={errors.lastName ? true : undefined}
                aria-describedby={errors.lastName ? "new-contact-last-name-error" : undefined}
                {...form.register("lastName")}
              />
              <FieldError id="new-contact-last-name-error">{errors.lastName?.message}</FieldError>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="new-contact-phone">Téléphone</Label>
            <Input
              id="new-contact-phone"
              type="tel"
              autoComplete="off"
              aria-invalid={errors.phone ? true : undefined}
              aria-describedby={errors.phone ? "new-contact-phone-error" : undefined}
              {...form.register("phone")}
            />
            <FieldError id="new-contact-phone-error">{errors.phone?.message}</FieldError>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-contact-type">Type</Label>
              <Controller
                control={form.control}
                name="type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="new-contact-type" className="w-full cursor-pointer">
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
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-contact-stage">Étape initiale</Label>
              <Controller
                control={form.control}
                name="pipelineStageId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={stages.length === 0}>
                    <SelectTrigger
                      id="new-contact-stage"
                      className="w-full cursor-pointer"
                      aria-invalid={errors.pipelineStageId ? true : undefined}
                    >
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
              />
            </div>
          </div>

          {stages.length === 0 ? (
            <p role="alert" className="text-destructive text-sm">
              Créez d'abord une étape dans les paramètres.{" "}
              <Link href="/parametres/etapes" className="cursor-pointer underline">
                Ouvrir les étapes
              </Link>
            </p>
          ) : null}

          {serverError ? (
            <p role="alert" className="text-destructive text-sm">
              {serverError.message}
              {serverError.existingContactId ? (
                <>
                  {" "}
                  <Link
                    href={`/contacts/${serverError.existingContactId}`}
                    className="cursor-pointer font-medium underline"
                  >
                    Voir la fiche
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              disabled={isSubmitting}
              onClick={() => handleOpenChange(false)}
            >
              Annuler
            </Button>
            <Button type="submit" className="cursor-pointer" disabled={isSubmitting || stages.length === 0}>
              {isSubmitting ? <Spinner aria-label="Création en cours" /> : null}
              Créer le contact
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
