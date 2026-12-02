/**
 * Réglages d'envoi du workspace (ADR 008 §1) : Expéditeur, identité légale, plafonds, mesure des ouvertures,
 * revue du texte de consentement des quiz. Ligne absente = Expéditeur incomplet et valeurs par défaut.
 */
import { eq, sql } from "drizzle-orm";

import { EMAIL_DEFAULT_DAILY_LIMIT, EMAIL_DEFAULT_MONTHLY_LIMIT } from "@/db/constants";
import { emailSettings } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { readEmailEnv } from "@/server/email/config";
import { type EmailTransportInfo, getEmailTransportInfo } from "@/server/email/transport";
import type { UpdateEmailSettingsData } from "@/server/schemas/email-settings";
import type { WorkspaceContext } from "@/server/services/workspace-context";

export type SenderField = "senderName" | "replyToEmail" | "legalName" | "legalAddress";

export type EmailSettingsView = {
  senderName: string | null;
  replyToEmail: string | null;
  legalName: string | null;
  legalAddress: string | null;
  dailyLimit: number;
  monthlyLimit: number;
  /** Plafonds réellement appliqués : le plus bas du workspace et de la plateforme. */
  effectiveDailyLimit: number;
  effectiveMonthlyLimit: number;
  /** Bornes de la plateforme (variables d'environnement), pour valider le formulaire. */
  platformDailyMax: number;
  platformMonthlyMax: number;
  trackOpens: boolean;
  /** Date ISO de la confirmation « j'ai revu le texte de consentement de mes quiz », `null` si jamais confirmée. */
  quizConsentReviewedAt: string | null;
  /** Les quatre champs de l'Expéditeur sont renseignés : sinon tout envoi (même de test) est refusé. */
  isComplete: boolean;
  missingFields: SenderField[];
  transport: EmailTransportInfo;
};

const SENDER_FIELDS: SenderField[] = ["senderName", "replyToEmail", "legalName", "legalAddress"];

export type SenderSettings = {
  senderName: string;
  replyToEmail: string;
  legalName: string;
  legalAddress: string;
};

type Row = {
  senderName: string | null;
  replyToEmail: string | null;
  legalName: string | null;
  legalAddress: string | null;
  dailyLimit: number;
  monthlyLimit: number;
  trackOpens: boolean;
  quizConsentReviewedAt: Date | null;
};

const SELECTION = {
  senderName: emailSettings.senderName,
  replyToEmail: emailSettings.replyToEmail,
  legalName: emailSettings.legalName,
  legalAddress: emailSettings.legalAddress,
  dailyLimit: emailSettings.dailyLimit,
  monthlyLimit: emailSettings.monthlyLimit,
  trackOpens: emailSettings.trackOpens,
  quizConsentReviewedAt: emailSettings.quizConsentReviewedAt,
};

const DEFAULT_ROW: Row = {
  senderName: null,
  replyToEmail: null,
  legalName: null,
  legalAddress: null,
  dailyLimit: EMAIL_DEFAULT_DAILY_LIMIT,
  monthlyLimit: EMAIL_DEFAULT_MONTHLY_LIMIT,
  trackOpens: false,
  quizConsentReviewedAt: null,
};

export async function loadEmailSettingsRow(workspaceId: string): Promise<Row> {
  const [row] = await db
    .select(SELECTION)
    .from(emailSettings)
    .where(eq(emailSettings.workspaceId, workspaceId))
    .limit(1);
  return row ?? DEFAULT_ROW;
}

/** Plafonds effectifs : le plus bas du workspace et de la plateforme (jour et mois). */
export function effectiveLimits(row: Pick<Row, "dailyLimit" | "monthlyLimit">): { daily: number; monthly: number } {
  const env = readEmailEnv();
  return {
    daily: Math.min(row.dailyLimit, env.dailyLimitMax),
    monthly: Math.min(row.monthlyLimit, env.monthlyLimitMax),
  };
}

function missingFieldsOf(row: Row): SenderField[] {
  return SENDER_FIELDS.filter((field) => !row[field]?.trim());
}

/** Expéditeur complet (les quatre champs) ou `null` : exigé par le lancement, l'envoi et le test. */
export function completeSender(row: Row): SenderSettings | null {
  if (missingFieldsOf(row).length > 0) return null;
  return {
    senderName: row.senderName as string,
    replyToEmail: row.replyToEmail as string,
    legalName: row.legalName as string,
    legalAddress: row.legalAddress as string,
  };
}

function toView(row: Row): EmailSettingsView {
  const env = readEmailEnv();
  const missingFields = missingFieldsOf(row);
  const limits = effectiveLimits(row);
  return {
    ...row,
    quizConsentReviewedAt: row.quizConsentReviewedAt?.toISOString() ?? null,
    effectiveDailyLimit: limits.daily,
    effectiveMonthlyLimit: limits.monthly,
    platformDailyMax: env.dailyLimitMax,
    platformMonthlyMax: env.monthlyLimitMax,
    isComplete: missingFields.length === 0,
    missingFields,
    transport: getEmailTransportInfo(),
  };
}

export async function getEmailSettings(ctx: WorkspaceContext): Promise<EmailSettingsView> {
  return toView(await loadEmailSettingsRow(ctx.workspaceId));
}

export async function updateEmailSettings(
  ctx: WorkspaceContext,
  data: UpdateEmailSettingsData,
): Promise<Result<EmailSettingsView>> {
  const env = readEmailEnv();
  if (data.dailyLimit > env.dailyLimitMax || data.monthlyLimit > env.monthlyLimitMax) {
    return fail(
      "VALIDATION",
      { reason: "limit_above_platform" },
      `Plafond au-dessus de la limite de la plateforme (${env.dailyLimitMax} par jour, ${env.monthlyLimitMax} par mois).`,
    );
  }
  if (data.monthlyLimit < data.dailyLimit) {
    return fail(
      "VALIDATION",
      { reason: "monthly_below_daily" },
      "Le plafond mensuel doit être au moins égal au plafond journalier.",
    );
  }
  try {
    const previous = await loadEmailSettingsRow(ctx.workspaceId);
    await db
      .insert(emailSettings)
      .values({ workspaceId: ctx.workspaceId, ...data })
      .onConflictDoUpdate({ target: emailSettings.workspaceId, set: { ...data, updatedAt: new Date() } });
    // Action sensible : changement de plafond journalisé (identifiants et valeurs, aucune donnée personnelle)
    if (previous.dailyLimit !== data.dailyLimit || previous.monthlyLimit !== data.monthlyLimit) {
      log("info", "email.settings.limits_changed", {
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        dailyLimit: data.dailyLimit,
        monthlyLimit: data.monthlyLimit,
      });
    }
    return ok(await getEmailSettings(ctx));
  } catch (e) {
    log("error", "email.settings.update_failed", {
      workspaceId: ctx.workspaceId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}

/**
 * L'admin confirme avoir revu le texte de consentement de ses quiz pour l'envoi d'e-mails : seules les versions de quiz
 * publiées APRÈS cet instant accordent un consentement valide (porte du texte, ADR 008 §3).
 */
export async function confirmQuizConsentReview(ctx: WorkspaceContext): Promise<Result<EmailSettingsView>> {
  try {
    await db
      .insert(emailSettings)
      .values({ workspaceId: ctx.workspaceId, quizConsentReviewedAt: sql`now()` as unknown as Date })
      .onConflictDoUpdate({
        target: emailSettings.workspaceId,
        set: { quizConsentReviewedAt: sql`now()`, updatedAt: new Date() },
      });
    log("info", "email.settings.quiz_consent_reviewed", { workspaceId: ctx.workspaceId, userId: ctx.userId });
    return ok(await getEmailSettings(ctx));
  } catch (e) {
    log("error", "email.settings.review_failed", {
      workspaceId: ctx.workspaceId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}
