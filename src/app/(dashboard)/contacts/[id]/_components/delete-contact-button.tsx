"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Button } from "@/components/ui/button";
import { deleteContactAction } from "@/server/actions/contacts";

/** Bouton « Supprimer » (rôle admin uniquement) et sa confirmation. */
export function DeleteContactButton({ contactId, contactName }: { contactId: string; contactName: string }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function confirmDelete() {
    setIsPending(true);
    setErrorMessage(null);
    const result = await deleteContactAction({ id: contactId });
    if (result.success) {
      toast.success("Contact supprimé");
      router.push("/contacts");
      return;
    }
    setIsPending(false);
    setErrorMessage(result.error);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive"
        aria-label="Supprimer le contact"
        onClick={() => {
          setErrorMessage(null);
          setIsOpen(true);
        }}
      >
        <Trash2 />
        Supprimer
      </Button>
      <DeleteConfirmationDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title="Supprimer ce contact ?"
        description={`« ${contactName} » et son historique d'activité seront supprimés définitivement. Cette action est irréversible.`}
        confirmLabel="Supprimer définitivement"
        isPending={isPending}
        errorMessage={errorMessage}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
