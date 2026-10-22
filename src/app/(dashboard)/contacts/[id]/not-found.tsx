import Link from "next/link";

import { UserX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function ContactNotFound() {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UserX />
        </EmptyMedia>
        <EmptyTitle>Contact introuvable</EmptyTitle>
        <EmptyDescription>Ce contact n'existe pas ou a été supprimé.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild className="cursor-pointer">
          <Link href="/contacts">Retour aux contacts</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
