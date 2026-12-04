"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { describeSequenceError } from "@/lib/email-ui";
import { createSequenceAction } from "@/server/actions/email-sequences";

/** « Nouvelle séquence » (éditeur, admin ; le parent masque sinon) : crée un brouillon avec un premier e-mail vide. */
export function NewSequenceButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function create() {
    if (isPending) return;
    setIsPending(true);
    const result = await createSequenceAction({});
    if (result.success) {
      router.push(`/emails/sequences/${result.data.id}`);
      return;
    }
    setIsPending(false);
    toast.error(describeSequenceError(result));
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
      Nouvelle séquence
    </Button>
  );
}
