"use client";

import type { ComponentProps } from "react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Bouton d'aperçu : il montre l'action prévue sans la brancher (aucun backend en maquette). */
export function MockButton({
  message = "Aperçu : cette action n'est pas encore branchée.",
  onClick,
  ...props
}: ComponentProps<typeof Button> & { message?: string }) {
  return (
    <Button
      {...props}
      className={`cursor-pointer ${props.className ?? ""}`}
      onClick={(event) => {
        onClick?.(event);
        toast.info(message);
      }}
    />
  );
}
