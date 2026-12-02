/**
 * Page publique de désinscription (ADR 008 §11) : sans barre latérale, mobile d'abord, aux couleurs du Profil de marque.
 * Désinscription en DEUX temps : le chargement de la page n'a jamais d'effet, un seul bouton « Me désinscrire » agit.
 * Jeton invalide : message neutre, sans marque ni information. Aucun lien vers la plateforme du coach.
 */
import type { ReactNode } from "react";

import { headers } from "next/headers";
import Image from "next/image";

import type { Metadata } from "next";

import { BRAND_COLOR_CLASSES } from "@/lib/brand-colors";
import { cn } from "@/lib/utils";
import { resubscribeAction, unsubscribeAction } from "@/server/actions/unsubscribe";
import { verifyUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { loadBrandProfile } from "@/server/services/brand-profile";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";
import { describeToken } from "@/server/services/unsubscribe";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Désinscription",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const MESSAGES: Record<string, string> = {
  desinscrit: "Vous êtes désinscrit(e) : vous ne recevrez plus nos messages.",
  deja: "Vous étiez déjà désinscrit(e).",
  reabonne: "Vous êtes de nouveau abonné(e).",
  refuse: "Le réabonnement n'est pas possible depuis ce lien.",
  test: "E-mail de test : aucune désinscription n'est enregistrée.",
  limite: "Trop de tentatives : réessayez dans quelques minutes.",
  erreur: "Une erreur est survenue : réessayez dans un instant.",
};
const ERROR_STATES = new Set(["refuse", "limite", "erreur"]);

function Shell({ children, header }: { children: ReactNode; header?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {header}
      <main className="mx-auto w-full max-w-md flex-1 px-5 py-10 sm:py-16">{children}</main>
    </div>
  );
}

export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ jeton: string }>;
  searchParams: Promise<{ etat?: string }>;
}) {
  const { jeton } = await params;
  const { etat } = await searchParams;

  const ipHash = hashIp(clientIp(await headers()));
  if (!(await consumeRateLimit(rateLimitKeys.unsubscribeView(ipHash), RATE_LIMITS.unsubscribeView))) {
    return (
      <Shell>
        <p role="alert" className="text-base">
          {MESSAGES.limite}
        </p>
      </Shell>
    );
  }

  const description = await describeToken(jeton);
  const payload = description.valid ? verifyUnsubscribeToken(jeton) : null;
  if (!description.valid || !payload) {
    return (
      <Shell>
        <h1 className="font-heading font-semibold text-2xl leading-8">Ce lien n'est plus valide</h1>
        <p className="mt-3 text-muted-foreground text-sm">
          Si vous souhaitez ne plus recevoir de messages, utilisez le lien présent dans le dernier e-mail reçu.
        </p>
      </Shell>
    );
  }

  const brand = await loadBrandProfile(payload.workspaceId, `/api/public/brand/${payload.workspaceId}/logo`);
  const theme = BRAND_COLOR_CLASSES[brand.color];
  const sender = description.senderName ?? brand.displayName;
  const message = etat ? MESSAGES[etat] : undefined;
  const isErrorMessage = etat ? ERROR_STATES.has(etat) : false;

  const header = (
    <header className="border-b">
      <div aria-hidden className={cn("h-1 w-full", theme.dot)} />
      <div className="mx-auto flex min-h-16 w-full max-w-md items-center gap-3 px-5 py-3">
        {brand.logoUrl ? (
          <Image
            src={brand.logoUrl}
            alt=""
            width={160}
            height={40}
            unoptimized
            className="h-10 w-auto max-w-40 object-contain"
          />
        ) : null}
        <span className="min-w-0 truncate font-heading font-semibold text-lg leading-7">{brand.displayName}</span>
      </div>
    </header>
  );

  const buttonBase =
    "inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-md px-4 font-medium text-base outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

  return (
    <Shell header={header}>
      <div className="space-y-6">
        {message ? (
          <p
            role={isErrorMessage ? "alert" : "status"}
            className={cn(
              "rounded-md px-4 py-3 text-sm",
              isErrorMessage ? "bg-destructive/10 text-destructive" : cn(theme.soft),
            )}
          >
            {message}
          </p>
        ) : null}

        {description.isTest ? (
          <div className="space-y-2">
            <h1 className="font-heading font-semibold text-2xl leading-8">E-mail de test</h1>
            <p className="text-muted-foreground text-sm">
              Ceci est un e-mail de test envoyé depuis {sender} : aucune désinscription n'est enregistrée.
            </p>
          </div>
        ) : description.isUnsubscribed ? (
          <div className="space-y-4">
            <h1 className="font-heading font-semibold text-2xl leading-8">Vous êtes désinscrit(e)</h1>
            <p className="text-muted-foreground text-sm">
              {description.maskedEmail ? <span className="break-all">{description.maskedEmail}</span> : null} ne recevra
              plus les messages de {sender}.
            </p>
            {description.canResubscribe ? (
              <form action={resubscribeAction} className="space-y-2 border-t pt-6">
                <p className="text-muted-foreground text-sm">Une erreur ? Vous pouvez vous réabonner.</p>
                <input type="hidden" name="token" value={jeton} />
                <button type="submit" className={cn(buttonBase, "border bg-background hover:bg-accent")}>
                  Se réabonner
                </button>
              </form>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <h1 className="font-heading font-semibold text-2xl leading-8">Se désinscrire de {sender} ?</h1>
            <p className="text-muted-foreground text-sm">
              {description.maskedEmail ? (
                <>
                  L'adresse <span className="break-all font-medium text-foreground">{description.maskedEmail}</span> ne
                  recevra plus aucun message de {sender}.
                </>
              ) : (
                "Vous ne recevrez plus aucun message."
              )}{" "}
              Rien n'est modifié tant que vous n'avez pas appuyé sur le bouton.
            </p>
            <form action={unsubscribeAction}>
              <input type="hidden" name="token" value={jeton} />
              <button type="submit" className={cn(buttonBase, theme.solid)}>
                Me désinscrire
              </button>
            </form>
          </div>
        )}
      </div>
    </Shell>
  );
}
