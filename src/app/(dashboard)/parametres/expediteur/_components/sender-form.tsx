"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { CircleAlert, CircleCheck, Lock } from "lucide-react";
import { toast } from "sonner";

import { SimulatedBanner } from "@/components/emails/simulated-banner";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EMAIL_SENDER_NAME_MAX_LENGTH } from "@/db/constants";
import { formatDateTime, formatNumber, SENDER_FIELD_LABELS } from "@/lib/email-ui";
import { confirmQuizConsentReviewAction, updateEmailSettingsAction } from "@/server/actions/email-settings";
import { updateEmailSettingsSchema } from "@/server/schemas/email-settings";
import type { EmailSettingsView } from "@/server/services/email-settings";

type FieldErrors = Partial<
  Record<"senderName" | "replyToEmail" | "legalName" | "legalAddress" | "dailyLimit" | "monthlyLimit", string>
>;

const LIMIT_MESSAGES: Record<string, string> = {
  limit_above_platform: "Ce plafond dépasse celui de la plateforme.",
  monthly_below_daily: "Le plafond mensuel ne peut pas être inférieur au plafond journalier.",
};

/** Paramètres > Expéditeur : identité d'envoi, plafonds, mesure des ouvertures et revue du consentement des quiz. */
export function SenderForm({ settings, canConfigure }: { settings: EmailSettingsView; canConfigure: boolean }) {
  const router = useRouter();
  const [senderName, setSenderName] = useState(settings.senderName ?? "");
  const [replyToEmail, setReplyToEmail] = useState(settings.replyToEmail ?? "");
  const [legalName, setLegalName] = useState(settings.legalName ?? "");
  const [legalAddress, setLegalAddress] = useState(settings.legalAddress ?? "");
  const [dailyLimit, setDailyLimit] = useState(String(settings.dailyLimit));
  const [monthlyLimit, setMonthlyLimit] = useState(String(settings.monthlyLimit));
  const [trackOpens, setTrackOpens] = useState(settings.trackOpens);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const isReadOnly = !canConfigure;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || isReadOnly) return;
    const parsed = updateEmailSettingsSchema.safeParse({
      senderName,
      replyToEmail,
      legalName,
      legalAddress,
      dailyLimit: Number(dailyLimit),
      monthlyLimit: Number(monthlyLimit),
      trackOpens,
    });
    const next: FieldErrors = {};
    const daily = Number(dailyLimit);
    const monthly = Number(monthlyLimit);
    if (!Number.isInteger(daily) || daily < 1) next.dailyLimit = "Saisissez un nombre entier supérieur à 0.";
    else if (daily > settings.platformDailyMax) {
      next.dailyLimit = `Au plus ${formatNumber(settings.platformDailyMax)} par jour (plafond de la plateforme).`;
    }
    if (!Number.isInteger(monthly) || monthly < 1) next.monthlyLimit = "Saisissez un nombre entier supérieur à 0.";
    else if (monthly > settings.platformMonthlyMax) {
      next.monthlyLimit = `Au plus ${formatNumber(settings.platformMonthlyMax)} par mois (plafond de la plateforme).`;
    } else if (!next.dailyLimit && monthly < daily) next.monthlyLimit = LIMIT_MESSAGES.monthly_below_daily;
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]) as keyof FieldErrors;
        if (key === "dailyLimit" || key === "monthlyLimit") continue;
        next[key] ??= issue.message;
      }
    }
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;

    setIsSaving(true);
    const result = await updateEmailSettingsAction(parsed.data);
    setIsSaving(false);
    if (!result.success) {
      const reason = result.details?.reason;
      if (reason === "limit_above_platform") setErrors({ dailyLimit: LIMIT_MESSAGES[reason] });
      else if (reason === "monthly_below_daily") setErrors({ monthlyLimit: LIMIT_MESSAGES[reason] });
      else toast.error(result.error);
      return;
    }
    toast.success("Expéditeur enregistré");
    router.refresh();
  }

  async function confirmReview() {
    setIsReviewing(true);
    const result = await confirmQuizConsentReviewAction({});
    setIsReviewing(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Revue du texte de consentement enregistrée");
    router.refresh();
  }

  return (
    <div className="space-y-10">
      {settings.transport.isSimulated ? <SimulatedBanner /> : null}
      {isReadOnly ? (
        <p role="status" className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          Seul un administrateur peut modifier l'Expéditeur.
        </p>
      ) : null}

      {settings.isComplete ? (
        <p className="flex items-center gap-2 text-sm">
          <CircleCheck className="size-4 text-success" strokeWidth={1.75} aria-hidden />
          <span className="font-medium">Expéditeur complet</span>
        </p>
      ) : (
        <p role="status" className="flex items-start gap-2 rounded-md bg-warning-subtle px-4 py-3 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <span>
            Expéditeur incomplet : aucun e-mail ne peut partir tant qu'il manque{" "}
            {settings.missingFields.map((field) => SENDER_FIELD_LABELS[field]).join(", ")}.
          </span>
        </p>
      )}

      <form onSubmit={save} noValidate className="space-y-10">
        <Panel title="Identité d'envoi" description="Ce que vos contacts voient dans leur boîte de réception">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="sender-name">Nom affiché</Label>
              <Input
                id="sender-name"
                value={senderName}
                maxLength={EMAIL_SENDER_NAME_MAX_LENGTH}
                disabled={isReadOnly}
                aria-invalid={Boolean(errors.senderName)}
                onChange={(event) => setSenderName(event.target.value)}
              />
              {errors.senderName ? (
                <p role="alert" className="text-destructive text-xs">
                  {errors.senderName}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sender-reply-to">Adresse de réponse</Label>
              <Input
                id="sender-reply-to"
                type="email"
                value={replyToEmail}
                maxLength={254}
                disabled={isReadOnly}
                aria-invalid={Boolean(errors.replyToEmail)}
                onChange={(event) => setReplyToEmail(event.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                Les réponses de vos contacts arrivent ici. L'adresse d'envoi technique est celle de la plateforme.
              </p>
              {errors.replyToEmail ? (
                <p role="alert" className="text-destructive text-xs">
                  {errors.replyToEmail}
                </p>
              ) : null}
            </div>
          </div>
        </Panel>

        <Panel title="Identité légale" description="Imprimée dans le pied de page de chaque e-mail : obligatoire">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="sender-legal-name">Raison sociale</Label>
              <Input
                id="sender-legal-name"
                value={legalName}
                maxLength={200}
                disabled={isReadOnly}
                aria-invalid={Boolean(errors.legalName)}
                onChange={(event) => setLegalName(event.target.value)}
              />
              {errors.legalName ? (
                <p role="alert" className="text-destructive text-xs">
                  {errors.legalName}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sender-legal-address">Adresse postale</Label>
              <Textarea
                id="sender-legal-address"
                value={legalAddress}
                rows={3}
                maxLength={400}
                disabled={isReadOnly}
                aria-invalid={Boolean(errors.legalAddress)}
                onChange={(event) => setLegalAddress(event.target.value)}
              />
              {errors.legalAddress ? (
                <p role="alert" className="text-destructive text-xs">
                  {errors.legalAddress}
                </p>
              ) : null}
            </div>
          </div>
        </Panel>

        <Panel title="Plafonds d'envoi" description="Au-delà, l'envoi reprend automatiquement le lendemain">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sender-daily">Par jour</Label>
              <Input
                id="sender-daily"
                type="number"
                inputMode="numeric"
                min={1}
                max={settings.platformDailyMax}
                value={dailyLimit}
                disabled={isReadOnly}
                aria-invalid={Boolean(errors.dailyLimit)}
                onChange={(event) => setDailyLimit(event.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                Au plus {formatNumber(settings.platformDailyMax)} (plafond de la plateforme). Appliqué :{" "}
                {formatNumber(settings.effectiveDailyLimit)}.
              </p>
              {errors.dailyLimit ? (
                <p role="alert" className="text-destructive text-xs">
                  {errors.dailyLimit}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sender-monthly">Par mois</Label>
              <Input
                id="sender-monthly"
                type="number"
                inputMode="numeric"
                min={1}
                max={settings.platformMonthlyMax}
                value={monthlyLimit}
                disabled={isReadOnly}
                aria-invalid={Boolean(errors.monthlyLimit)}
                onChange={(event) => setMonthlyLimit(event.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                Au plus {formatNumber(settings.platformMonthlyMax)} (plafond de la plateforme). Appliqué :{" "}
                {formatNumber(settings.effectiveMonthlyLimit)}.
              </p>
              {errors.monthlyLimit ? (
                <p role="alert" className="text-destructive text-xs">
                  {errors.monthlyLimit}
                </p>
              ) : null}
            </div>
          </div>
        </Panel>

        <Panel title="Mesure des ouvertures" description="Désactivée par défaut">
          <div className="flex items-start gap-3">
            <Switch
              id="sender-track-opens"
              className="mt-1 cursor-pointer"
              checked={trackOpens}
              disabled={isReadOnly}
              onCheckedChange={setTrackOpens}
            />
            <Label htmlFor="sender-track-opens" className="cursor-pointer font-normal text-sm leading-6">
              Mesurer les ouvertures d'e-mails
              <span className="block text-muted-foreground text-xs">
                Indicatif seulement : les messageries bloquent ou simulent souvent la mesure. Elle ajoute un pixel
                invisible aux e-mails ; laissez-la désactivée si vous préférez ne rien suivre.
              </span>
            </Label>
          </div>
        </Panel>

        {isReadOnly ? null : (
          <Button type="submit" className="cursor-pointer max-md:h-11" disabled={isSaving}>
            {isSaving ? <Spinner aria-label="Enregistrement en cours" /> : null}
            Enregistrer
          </Button>
        )}
      </form>

      <Panel title="Consentement de vos quiz" description="Avant d'écrire aux personnes qui ont passé un quiz">
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Le texte de consentement par défaut d'un quiz ne promet pas d'e-mail. Relisez celui de vos quiz (promesse
            claire de messages par e-mail, désinscription possible, identité de l'Expéditeur), republiez-les, puis
            confirmez ici.
          </p>
          {settings.quizConsentReviewedAt ? (
            <p className="flex items-center gap-2">
              <CircleCheck className="size-4 text-success" strokeWidth={1.75} aria-hidden />
              Revu le {formatDateTime(settings.quizConsentReviewedAt)}.
            </p>
          ) : null}
          {isReadOnly ? null : (
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer max-md:h-11"
              disabled={isReviewing}
              onClick={() => void confirmReview()}
            >
              {isReviewing ? <Spinner aria-label="Enregistrement en cours" /> : null}
              J'ai revu le texte de consentement de mes quiz
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}
