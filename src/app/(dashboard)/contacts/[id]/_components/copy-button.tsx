"use client";

import { useState } from "react";

import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

const FEEDBACK_MS = 1500;

/** Copie une valeur dans le presse-papiers ; l'icône confirme brièvement la copie. */
export function CopyButton({ value, label, successMessage }: { value: string; label: string; successMessage: string }) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setIsCopied(true);
      toast.success(successMessage);
      setTimeout(() => setIsCopied(false), FEEDBACK_MS);
    } catch {
      toast.error("Impossible de copier");
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      className="cursor-pointer text-muted-foreground"
      onClick={() => void copy()}
    >
      {isCopied ? <Check /> : <Copy />}
    </Button>
  );
}
