// Accès direct à la base de TEST pour les parcours « Emails » (Phase 3) : Expéditeur, consentements, Campagnes, jetons.
// Garde-fou `assertTestDatabaseUrl` (via `withPool`) : jamais la base de développement. Dates : `now()` côté base.
import { withPool, workspaceIdOf } from "./segmentation-db";

export type ConsentState = "valid" | "unknown" | "unsubscribed" | "unreachable";

/** Vide Campagnes, messages, plafonds, attestations et réglages d'Expéditeur du workspace de test. */
export async function resetEmails(email: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`DELETE FROM email_messages WHERE workspace_id = $1`, [ws]);
    // Séquences (e-mails, versions et inscriptions en cascade) : une Séquence active laissée par un test inscrirait les
    // contacts étiquetés par les suivants
    await pool.query(`DELETE FROM email_sequences WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM email_campaigns WHERE workspace_id = $1`, [ws]);
    // Après les Campagnes : la clé `email_campaigns_template_fk` (NO ACTION) refuse un Modèle encore référencé
    await pool.query(`DELETE FROM email_templates WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM email_usage WHERE workspace_id = $1`, [ws]);
    await pool.query(`UPDATE contacts SET consent_attestation_id = NULL WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM consent_attestations WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM email_settings WHERE workspace_id = $1`, [ws]);
  });
}

/** Expéditeur complet (ou vidé) du workspace de test. */
export async function setSender(email: string, isComplete: boolean): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`DELETE FROM email_settings WHERE workspace_id = $1`, [ws]);
    if (!isComplete) return;
    await pool.query(
      `INSERT INTO email_settings (workspace_id, sender_name, reply_to_email, legal_name, legal_address)
       VALUES ($1, 'BLM Consulting', 'medo@example.test', 'BLM Consulting SAS', '12 rue des Lilas, 75011 Paris')`,
      [ws],
    );
  });
}

/** Pose l'état de consentement d'un contact existant. */
export async function setConsent(email: string, contactEmail: string, state: ConsentState): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const sets: Record<ConsentState, string> = {
      valid: `consent_status = 'granted', consent_at = now(), consent_source = 'Test E2E'`,
      unknown: `consent_status = 'unknown'`,
      unsubscribed: `consent_status = 'withdrawn', consent_withdrawn_at = now(), consent_withdrawn_reason = 'link'`,
      unreachable: `consent_status = 'granted', consent_at = now(), consent_source = 'Test E2E', unreachable_at = now()`,
    };
    await pool.query(`UPDATE contacts SET ${sets[state]} WHERE workspace_id = $1 AND email = $2`, [ws, contactEmail]);
  });
}

export async function consentStatusOf(email: string, contactEmail: string): Promise<string> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ consent_status: string }>(
      `SELECT consent_status FROM contacts WHERE workspace_id = $1 AND email = $2`,
      [ws, contactEmail],
    );
    return rows[0]?.consent_status ?? "absent";
  });
}

/** Jeton de désinscription lu dans l'en-tête `List-Unsubscribe` du message simulé d'un contact. */
export async function unsubscribeTokenOf(email: string, contactEmail: string): Promise<string | null> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ header: string | null }>(
      `SELECT m.rendered->'headers'->>'List-Unsubscribe' AS header
       FROM email_messages m JOIN contacts c ON c.id = m.contact_id AND c.workspace_id = m.workspace_id
       WHERE m.workspace_id = $1 AND c.email = $2 AND m.rendered IS NOT NULL ORDER BY m.created_at DESC LIMIT 1`,
      [ws, contactEmail],
    );
    const match = rows[0]?.header?.match(/\/([A-Za-z0-9._-]+)>$/);
    return match?.[1] ?? null;
  });
}

export type CampaignSnapshot = {
  name: string;
  status: string;
  subject: string;
  content: unknown;
  templateId: string | null;
  updatedAt: string;
};

/** État d'une Campagne du workspace de test (contrôle « Campagne intacte »), `null` si absente. */
export async function campaignSnapshot(email: string, campaignId: string): Promise<CampaignSnapshot | null> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<CampaignSnapshot>(
      `SELECT name, status, subject, content, template_id AS "templateId", updated_at::text AS "updatedAt"
       FROM email_campaigns WHERE workspace_id = $1 AND id = $2`,
      [ws, campaignId],
    );
    return rows[0] ?? null;
  });
}

export async function countTemplates(email: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM email_templates WHERE workspace_id = $1`,
      [ws],
    );
    return rows[0]?.n ?? 0;
  });
}

export async function countCampaigns(email: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM email_campaigns WHERE workspace_id = $1`,
      [ws],
    );
    return rows[0]?.n ?? 0;
  });
}

export async function countMessages(email: string, status?: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM email_messages WHERE workspace_id = $1 AND ($2::text IS NULL OR status = $2)`,
      [ws, status ?? null],
    );
    return rows[0]?.n ?? 0;
  });
}

export async function countInteractions(email: string, type: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM interactions WHERE workspace_id = $1 AND type = $2`,
      [ws, type],
    );
    return rows[0]?.n ?? 0;
  });
}

/** Plafonds du workspace de test (le plus bas de ceux-ci et de la plateforme s'applique). Après `setSender(..., true)`. */
export async function setDailyLimit(email: string, daily: number): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(
      `UPDATE email_settings SET daily_limit = $2, monthly_limit = GREATEST(monthly_limit, $2) WHERE workspace_id = $1`,
      [ws, daily],
    );
  });
}

/** « Le lendemain » : le compteur du jour est remis à zéro (le plafond du mois reste). */
export async function startNewDay(email: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`DELETE FROM email_usage WHERE workspace_id = $1 AND kind = 'day'`, [ws]);
  });
}

/** Transforme `count` messages en attente en échecs définitifs (panne du fournisseur simulée). */
export async function failQueuedMessages(email: string, count: number): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rowCount } = await pool.query(
      `UPDATE email_messages SET status = 'failed', failed_at = now(), last_error_code = 'provider_error', attempts = 3
       WHERE id IN (SELECT id FROM email_messages WHERE workspace_id = $1 AND status = 'queued' ORDER BY id LIMIT $2)`,
      [ws, count],
    );
    return rowCount ?? 0;
  });
}

/** Nombre de contacts distincts servis (messages « sent ») : contrôle « un seul envoi par contact ». */
export async function distinctSentContacts(email: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(DISTINCT contact_id)::int AS n FROM email_messages WHERE workspace_id = $1 AND status = 'sent'`,
      [ws],
    );
    return rows[0]?.n ?? 0;
  });
}

export type EngagementSeed = {
  contactEmail: string;
  delivered?: boolean;
  unsubscribed?: boolean;
  /** Une entrée par événement « clicked » reçu (liens, doublons de destinataire compris). */
  clicks?: string[];
};

/** Campagne envoyée hier avec ses messages et événements de clic ; renvoie son identifiant. Dates : `now()` côté base. */
export async function seedEngagement(email: string, name: string, messages: EngagementSeed[]): Promise<string> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO email_campaigns (workspace_id, name, subject, status, target_mode, launched_at, recipient_count)
       VALUES ($1, $2, 'Objet de test', 'sent', 'all', now() - interval '1 day', $3) RETURNING id`,
      [ws, name, messages.length],
    );
    const campaignId = rows[0]?.id ?? "";
    for (const message of messages) {
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO email_messages (workspace_id, campaign_id, contact_id, status, dedupe_key, transport, sent_at, delivered_at, unsubscribed_at)
         SELECT $1::uuid, $2::uuid, c.id, $4::text, 'campaign:' || ($2::uuid)::text || ':' || c.id::text, 'resend',
                now() - interval '1 day', CASE WHEN $5::boolean THEN now() - interval '1 day' END, CASE WHEN $6::boolean THEN now() - interval '1 day' END
         FROM contacts c WHERE c.workspace_id = $1::uuid AND c.email = $3::text RETURNING id`,
        [
          ws,
          campaignId,
          message.contactEmail,
          message.delivered === false ? "sent" : "delivered",
          message.delivered !== false,
          message.unsubscribed === true,
        ],
      );
      const messageId = inserted.rows[0]?.id;
      if (!messageId) throw new Error(`contact introuvable : ${message.contactEmail}`);
      for (const link of message.clicks ?? []) {
        await pool.query(
          `INSERT INTO email_events (workspace_id, message_id, provider_event_id, type, occurred_at, data)
           VALUES ($1, $2, gen_random_uuid()::text, 'clicked', now() - interval '1 day', jsonb_build_object('link', $3::text))`,
          [ws, messageId, link],
        );
      }
    }
    return campaignId;
  });
}
