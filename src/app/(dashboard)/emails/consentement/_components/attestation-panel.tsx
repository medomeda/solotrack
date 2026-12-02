"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { CircleAlert, CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { formatNumber, plural } from "@/lib/email-ui";
import { attestConsentAction, previewAttestationAction } from "@/server/actions/consent";
import type { AttestationPreview } from "@/server/services/consent";

/** Portée en forme « fil » des actions groupées (sélection ou tous les résultats d'un filtre). */
export type AttestationScope = unknown;

type Done = { contactCount: number; skippedValid: number; skippedWithdrawn: number };

/**
 * Consentement attesté en masse (admin) : aperçu « N contacts deviendront valides », texte exact de l'attestation,
 * référence de preuve obligatoire, case « Je certifie… », puis résultat. Le texte est une constante du serveur.
 */
export function AttestationPanel({
  scope,
  scopeLabel,
  refreshOnDone = false,
}: {
  scope: AttestationScope;
  scopeLabel?: string;
  /** Recharge les données du serveur après l'attestation (Liste des contacts) ; faux sur la page dédiée, qui garde son résultat affiché. */
  refreshOnDone?: boolean;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<AttestationPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [proof, setProof] = useState("");
  const [isCertified, setIsCertified] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [reload, setReload] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: la portée est fixée à l'ouverture
  useEffect(() => {
    let isCancelled = false;
    setLoadError(null);
    void (async () => {
      const result = await previewAttestationAction({ scope });
      if (isCancelled) return;
      if (result.success) setPreview(result.data);
      else
        setLoadError(
          result.details?.currentCount !== undefined
            ? "Le nombre de contacts a changé : rechargez la page."
            : result.error,
        );
    })();
    return () => {
      isCancelled = true;
    };
  }, [reload]);

  async function submit() {
    if (!preview || isPending) return;
    setIsPending(true);
    setError(null);
    const result = await attestConsentAction({
      scope,
      proofReference: proof,
      scopeLabel,
      acknowledged: true,
      expectedCount: preview.willBecomeValid,
    });
    setIsPending(false);
    if (result.success) {
      setDone({
        contactCount: result.data.contactCount,
        skippedValid: result.data.skippedValid,
        skippedWithdrawn: result.data.skippedWithdrawn,
      });
      if (refreshOnDone) router.refresh();
      return;
    }
    setError(result.error);
    if (result.details?.currentCount !== undefined || result.details?.reason === "count_changed") {
      setPreview(null);
      setReload((n) => n + 1);
    }
  }

  if (done) {
    return (
      <div role="status" className="space-y-3 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <CircleCheck className="size-4 text-success" strokeWidth={1.75} aria-hidden />
          Consentement enregistré pour {formatNumber(done.contactCount)}{" "}
          {plural(done.contactCount, "contact", "contacts")}.
        </p>
        <p className="text-muted-foreground">
          {formatNumber(done.skippedValid)} déjà {plural(done.skippedValid, "valide", "valides")} (inchangés),{" "}
          {formatNumber(done.skippedWithdrawn)}{" "}
          {plural(done.skippedWithdrawn, "désinscrit ignoré", "désinscrits ignorés")}. Une Activité a été ajoutée à
          chaque fiche.
        </p>
        <Button asChild variant="outline" className="cursor-pointer">
          <Link href="/emails">Retour à Emails</Link>
        </Button>
      </div>
    );
  }
  if (loadError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {loadError}
      </p>
    );
  }
  if (!preview) return <Skeleton className="h-40 w-full" aria-label="Calcul en cours" />;

  const canSubmit = proof.trim().length > 0 && isCertified && preview.willBecomeValid > 0 && !isPending;

  return (
    <div className="space-y-5">
      <p className="text-base" data-testid="attest-count">
        <strong className="font-semibold tabular-nums">{formatNumber(preview.willBecomeValid)}</strong>{" "}
        {plural(preview.willBecomeValid, "contact deviendra valide", "contacts deviendront valides")}
        <span className="block text-muted-foreground text-sm">
          Sur {formatNumber(preview.matched)} : {formatNumber(preview.alreadyValid)} déjà valides,{" "}
          {formatNumber(preview.withdrawn)} désinscrits (jamais modifiés).
        </span>
      </p>
      <blockquote className="border-l-2 pl-4 text-sm">{preview.statementText}</blockquote>
      <div className="space-y-1.5">
        <Label htmlFor="attest-proof">Référence de la preuve</Label>
        <Input
          id="attest-proof"
          value={proof}
          maxLength={500}
          placeholder="Ex. export de l'ancien outil, mars 2026, fichier conservé"
          onChange={(event) => setProof(event.target.value)}
        />
        <p className="text-muted-foreground text-xs">
          Obligatoire. L'attestation engage votre responsabilité ; elle ne remplace pas la preuve, à conserver.
        </p>
      </div>
      <div className="flex items-start gap-3">
        <Checkbox
          id="attest-certify"
          className="mt-1 cursor-pointer"
          checked={isCertified}
          onCheckedChange={(checked) => setIsCertified(checked === true)}
        />
        <Label htmlFor="attest-certify" className="cursor-pointer font-normal text-sm leading-6">
          Je certifie ce qui précède pour {formatNumber(preview.willBecomeValid)}{" "}
          {plural(preview.willBecomeValid, "contact", "contacts")}.
        </Label>
      </div>
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-destructive text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {error}
        </p>
      ) : null}
      <Button type="button" className="cursor-pointer max-md:h-11" disabled={!canSubmit} onClick={() => void submit()}>
        {isPending ? <Spinner aria-label="Enregistrement en cours" /> : null}
        Enregistrer le consentement de {formatNumber(preview.willBecomeValid)}{" "}
        {plural(preview.willBecomeValid, "contact", "contacts")}
      </Button>
    </div>
  );
}
