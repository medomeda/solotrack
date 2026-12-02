"use client";

import { useState } from "react";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

import { AttestationPanel, type AttestationScope } from "./attestation-panel";

/**
 * Page d'attestation : le panneau reste affiché après l'enregistrement (l'action recharge les données du serveur,
 * qui ne comptent plus aucun consentement inconnu) pour que le résultat reste visible.
 */
export function AttestationGate({ unknownCount, scope }: { unknownCount: number; scope: AttestationScope }) {
  const [wasActive] = useState(unknownCount > 0);
  if (!wasActive) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyTitle>Aucun contact au consentement inconnu</EmptyTitle>
          <EmptyDescription>Tous vos contacts ont déjà un état de consentement.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline" className="cursor-pointer">
            <Link href="/emails">Retour à Emails</Link>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return <AttestationPanel scope={scope} scopeLabel="Tous les contacts au consentement inconnu" />;
}
