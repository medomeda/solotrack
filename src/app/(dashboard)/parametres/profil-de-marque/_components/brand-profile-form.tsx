"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Check, ImageUp, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { BrandHeader } from "@/components/lead-magnets/brand-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  BRAND_COLORS,
  BRAND_DISPLAY_NAME_MAX_LENGTH,
  BRAND_LOGO_MAX_BYTES,
  BRAND_LOGO_MIME_TYPES,
  type BrandColor,
} from "@/db/constants";
import { BRAND_COLOR_CLASSES } from "@/lib/brand-colors";
import { RESULT_MESSAGES } from "@/lib/result";
import { cn } from "@/lib/utils";
import { removeBrandLogoAction, updateBrandProfileAction, uploadBrandLogoAction } from "@/server/actions/brand-profile";
import { updateBrandProfileSchema } from "@/server/schemas/brand-profile";
import type { BrandProfileView } from "@/server/services/brand-profile";

/** Contrôle immédiat du fichier (le serveur revérifie le type réel sur les octets). */
export function logoFileError(file: { type: string; size: number }): string | null {
  if (!(BRAND_LOGO_MIME_TYPES as readonly string[]).includes(file.type))
    return "Format non accepté : PNG, JPEG ou WebP.";
  if (file.size === 0) return "Fichier vide.";
  if (file.size > BRAND_LOGO_MAX_BYTES) return "Logo trop lourd : 256 Kio au maximum.";
  return null;
}

/** Profil de marque : nom affiché, couleur (une des 8 teintes), logo ; aperçu de l'en-tête de la page publique. */
export function BrandProfileForm({ brand, canConfigure }: { brand: BrandProfileView; canConfigure: boolean }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(brand.displayName);
  const [color, setColor] = useState<BrandColor>(brand.color);
  const [logoUrl, setLogoUrl] = useState(brand.logoUrl);
  const [nameError, setNameError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLogoPending, setIsLogoPending] = useState(false);
  const isDirty = displayName !== brand.displayName || color !== brand.color;
  const isReadOnly = !canConfigure;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || isReadOnly) return;
    const parsed = updateBrandProfileSchema.safeParse({ displayName, color });
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? "Données invalides");
      return;
    }
    setIsSaving(true);
    const result = await updateBrandProfileAction(parsed.data);
    setIsSaving(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Profil de marque enregistré");
    router.refresh();
  }

  async function uploadLogo(file: File) {
    const error = logoFileError(file);
    if (error) {
      setLogoError(error);
      return;
    }
    setIsLogoPending(true);
    setLogoError(null);
    const form = new FormData();
    form.append("logo", file);
    const result = await uploadBrandLogoAction(form);
    setIsLogoPending(false);
    if (fileInput.current) fileInput.current.value = "";
    if (!result.success) {
      setLogoError(
        result.error === RESULT_MESSAGES.VALIDATION
          ? "Fichier refusé : PNG, JPEG ou WebP de 256 Kio au maximum."
          : result.error,
      );
      return;
    }
    setLogoUrl(result.data.logoUrl);
    toast.success("Logo enregistré");
    router.refresh();
  }

  async function removeLogo() {
    setIsLogoPending(true);
    setLogoError(null);
    const result = await removeBrandLogoAction();
    setIsLogoPending(false);
    if (!result.success) {
      setLogoError(result.error);
      return;
    }
    setLogoUrl(null);
    toast.success("Logo retiré");
    router.refresh();
  }

  const preview = { displayName, color, logoUrl };
  const classes = BRAND_COLOR_CLASSES[color];

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-10">
        {isReadOnly ? (
          <p role="status" className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-sm">
            <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            Seul un admin peut modifier le profil de marque.
          </p>
        ) : null}
        {!brand.isConfigured && !isReadOnly ? (
          <p className="text-muted-foreground text-sm">
            Valeurs par défaut (nom du workspace, teinte Bleu) tant que vous n'avez rien enregistré.
          </p>
        ) : null}

        <form onSubmit={save} noValidate>
          <Panel title="Identité" description="Affichée en tête de chaque page publique">
            <div className="space-y-6">
              <div className="grid gap-1.5">
                <Label htmlFor="brand-name">Nom affiché</Label>
                <Input
                  id="brand-name"
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    setNameError(null);
                  }}
                  maxLength={BRAND_DISPLAY_NAME_MAX_LENGTH}
                  disabled={isReadOnly}
                  autoComplete="organization"
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? "brand-name-error" : undefined}
                  className="max-w-md md:text-sm"
                />
                {nameError ? (
                  <p id="brand-name-error" className="text-destructive text-sm">
                    {nameError}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-2">
                <span id="brand-color-label" className="font-medium text-sm leading-none">
                  Couleur principale
                </span>
                <div role="radiogroup" aria-labelledby="brand-color-label" className="flex flex-wrap gap-2">
                  {BRAND_COLORS.map((key) => {
                    const isSelected = key === color;
                    return (
                      // biome-ignore lint/a11y/useSemanticElements: pastilles de couleur, le bouton radio natif ne peut pas être stylé ainsi
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={BRAND_COLOR_CLASSES[key].label}
                        title={BRAND_COLOR_CLASSES[key].label}
                        disabled={isReadOnly}
                        onClick={() => setColor(key)}
                        className={cn(
                          "flex size-8 cursor-pointer items-center justify-center rounded-full outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60",
                          BRAND_COLOR_CLASSES[key].dot,
                          isSelected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                        )}
                      >
                        {isSelected ? <Check className="size-4 text-background" strokeWidth={2.5} aria-hidden /> : null}
                      </button>
                    );
                  })}
                </div>
                <p className="text-muted-foreground text-xs">
                  Teinte {BRAND_COLOR_CLASSES[color].label} : une des huit de la plateforme, contraste garanti en clair
                  et en sombre.
                </p>
              </div>

              {!isReadOnly ? (
                <Button type="submit" className="cursor-pointer" disabled={isSaving || !isDirty}>
                  {isSaving ? <Spinner aria-label="Enregistrement en cours" /> : null}
                  Enregistrer
                </Button>
              ) : null}
            </div>
          </Panel>
        </form>

        <Panel title="Logo" description="PNG, JPEG ou WebP, 256 Kio au maximum ; carré de préférence">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {logoUrl ? (
                // biome-ignore lint/performance/noImgElement: logo servi par notre route, sans optimisation Next
                <img src={logoUrl} alt="Logo actuel" className="size-14 rounded-md border bg-card object-contain" />
              ) : (
                <span className="flex size-14 items-center justify-center rounded-md border border-dashed text-muted-foreground text-xs">
                  Aucun
                </span>
              )}
              {!isReadOnly ? (
                <>
                  <input
                    ref={fileInput}
                    id="brand-logo"
                    type="file"
                    accept={BRAND_LOGO_MIME_TYPES.join(",")}
                    className="sr-only"
                    aria-describedby={logoError ? "brand-logo-error" : undefined}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadLogo(file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="cursor-pointer"
                    disabled={isLogoPending}
                    onClick={() => fileInput.current?.click()}
                  >
                    {isLogoPending ? <Spinner aria-label="Envoi en cours" /> : <ImageUp />}
                    {logoUrl ? "Remplacer le logo" : "Choisir un logo"}
                  </Button>
                  {logoUrl ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="cursor-pointer"
                      disabled={isLogoPending}
                      onClick={() => void removeLogo()}
                    >
                      <Trash2 />
                      Retirer
                    </Button>
                  ) : null}
                </>
              ) : null}
            </div>
            {logoError ? (
              <p id="brand-logo-error" role="alert" className="text-destructive text-sm">
                {logoError}
              </p>
            ) : null}
          </div>
        </Panel>
      </div>

      <Panel title="Aperçu" description="L'en-tête de la page publique d'un quiz">
        <figure className="overflow-hidden rounded-lg border bg-background">
          <BrandHeader brand={preview} />
          <div inert className="space-y-4 px-6 py-8">
            <p className="font-heading font-semibold text-2xl leading-8">Talent Impact</p>
            <p className="text-muted-foreground text-sm">Découvrez votre profil en quelques questions.</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full w-1/3 rounded-full", classes.dot)} />
            </div>
            <span className={cn("flex h-11 items-center justify-center rounded-md font-medium text-sm", classes.solid)}>
              Commencer
            </span>
          </div>
          <figcaption className="sr-only">Aperçu de l'en-tête et du bouton aux couleurs choisies</figcaption>
        </figure>
      </Panel>
    </div>
  );
}
