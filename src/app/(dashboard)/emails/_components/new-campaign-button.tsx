"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { describeEmailError } from "@/lib/email-ui";
import { createCampaignAction } from "@/server/actions/email-campaigns";

/** « Nouvelle campagne » : crée un brouillon vide et ouvre l'éditeur. Éditeur ou admin seulement (le parent masque sinon). */
export function NewCampaignButton({
  variant = "default",
  label = "Nouvelle campagne",
}: {
  variant?: "default" | "outline";
  label?: string;
}) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function create() {
    if (isPending) return;
    setIsPending(true);
    const result = await createCampaignAction({});
    if (result.success) {
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setIsPending(false);
    toast.error(describeEmailError(result));
  }

  return (
    <Button
      type="button"
      variant={variant}
      className="cursor-pointer"
      disabled={isPending}
      onClick={() => void create()}
    >
      {isPending ? <Spinner aria-label="Création en cours" /> : <Plus />}
      {label}
    </Button>
  );
}
