import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex h-dvh flex-col items-center justify-center space-y-2 text-center">
      <h1 className="font-semibold text-2xl">Page introuvable</h1>
      <p className="text-muted-foreground">La page que vous cherchez n&apos;existe pas ou a été déplacée.</p>
      <Button asChild variant="outline" className="cursor-pointer">
        <Link prefetch={false} href="/contacts">
          Retour à l&apos;accueil
        </Link>
      </Button>
    </div>
  );
}
