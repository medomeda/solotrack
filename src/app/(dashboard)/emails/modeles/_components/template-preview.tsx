"use client";

import { createContext, type ReactNode, type RefObject, useContext, useRef, useState } from "react";

import { Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { TemplateSummary } from "@/server/services/email-templates";

import { TemplatePreviewDialog } from "./template-preview-dialog";
import { TemplateSketch } from "./template-sketch";
import type { TemplateSource } from "./use-create-from-template";

type PreviewContextValue = { name: string; openPreview: () => void; buttonRef: RefObject<HTMLButtonElement | null> };

const PreviewContext = createContext<PreviewContextValue | null>(null);

function usePreview(): PreviewContextValue {
  const value = useContext(PreviewContext);
  if (!value) throw new Error("TemplatePreview manquant autour du déclencheur d'aperçu");
  return value;
}

/**
 * Carte d'un Modèle avec aperçu : partage l'état d'ouverture du dialogue entre la silhouette et le bouton « Aperçu ».
 * Tous les rôles peuvent prévisualiser ; `canWrite` n'affiche que « Utiliser ce Modèle » dans le dialogue.
 */
export function TemplatePreview({
  source,
  canWrite,
  children,
}: {
  source: TemplateSource;
  canWrite: boolean;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Le focus revient au bouton « Aperçu » à la fermeture, même si l'aperçu a été ouvert depuis la silhouette
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <PreviewContext.Provider value={{ name: source.name, openPreview: () => setIsOpen(true), buttonRef }}>
      {children}
      <TemplatePreviewDialog
        source={source}
        canWrite={canWrite}
        open={isOpen}
        onOpenChange={setIsOpen}
        returnFocusRef={buttonRef}
      />
    </PreviewContext.Provider>
  );
}

/** Bouton « Aperçu » d'une carte : seul déclencheur au clavier et pour les lecteurs d'écran. */
export function TemplatePreviewButton() {
  const { name, openPreview, buttonRef } = usePreview();
  return (
    <Button
      ref={buttonRef}
      type="button"
      variant="ghost"
      size="sm"
      className="shrink-0 cursor-pointer max-md:h-11"
      aria-label={`Aperçu de ${name}`}
      onClick={openPreview}
    >
      <Eye />
      Aperçu
    </Button>
  );
}

/**
 * Silhouette cliquable : raccourci à la souris vers le même aperçu. Hors de l'ordre de tabulation et masquée aux
 * technologies d'assistance, puisque le bouton « Aperçu » de la carte fait la même chose (pas de doublon annoncé).
 */
export function TemplatePreviewSketch({ blockTypes }: { blockTypes: TemplateSummary["blockTypes"] }) {
  const { openPreview } = usePreview();
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      className="block w-full cursor-pointer rounded-lg text-left transition-opacity hover:opacity-80"
      onClick={openPreview}
    >
      <TemplateSketch blockTypes={blockTypes} />
    </button>
  );
}
