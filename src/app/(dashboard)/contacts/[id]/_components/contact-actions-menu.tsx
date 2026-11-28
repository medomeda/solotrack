"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { MoreHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteContactAction } from "@/server/actions/contacts";

/** Menu « Plus d'actions » (rôle admin) : suppression du contact, avec confirmation. */
export function ContactActionsMenu({ contactId, contactName }: { contactId: string; contactName: string }) {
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="icon" className="cursor-pointer" aria-label="Plus d'actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer"
            onSelect={() => {
              setErrorMessage(null);
              setIsOpen(true);
            }}
          >
            <Trash2 />
            Supprimer le contact
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
