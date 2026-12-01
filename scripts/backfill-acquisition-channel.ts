/**
 * Script : reprise des canaux d'arrivée (ADR 007 §4, spec Phase 2 §9 ter).
 *
 * Donne leur premier canal aux contacts CRÉÉS par un quiz avant l'épic 2.5, à partir de leur plus ancienne Activité
 * « Quiz complété ». Un contact importé, saisi ou créé par l'API n'est jamais touché. Aucune Activité créée,
 * `updated_at` inchangé, idempotent (relançable sans risque).
 *
 * Usage :
 *   npm run db:backfill-channel -- --dry-run   # rapport seulement, aucune écriture
 *   npm run db:backfill-channel                # écriture, sur la base de DATABASE_URL
 *
 * À lancer APRÈS la migration 0004 et après le déploiement du code qui écrit le canal à la création.
 * Refusé en production (à lancer via /migrate-db, avec accord).
 */

import { db } from "@/lib/db";
import { backfillAcquisitionChannels } from "@/server/services/acquisition-backfill";
import { getOwnHosts } from "@/server/services/own-hosts";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== "--dry-run");
  if (unknown.length > 0) throw new Error(`Option inconnue : ${unknown.join(" ")} (seul --dry-run existe)`);
  const dryRun = args.includes("--dry-run");

  if (process.env.NODE_ENV === "production") throw new Error("reprise refusée en production (passer par /migrate-db)");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL manquante");
  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, "");

  const report = await backfillAcquisitionChannels({ dryRun, ownHosts: getOwnHosts() });

  console.log(`\nBase : ${databaseName}${dryRun ? "  (--dry-run : aucune écriture)" : ""}`);
  console.log(
    `Candidats : ${report.candidates} · ${dryRun ? "à mettre à jour" : "mis à jour"} : ${report.updated} · laissés « Non attribué » : ${report.unattributed}`,
  );
  for (const workspace of report.workspaces) {
    const channels = Object.entries(workspace.byChannel)
      .map(([channel, count]) => `${channel} ${count}`)
      .join(", ");
    console.log(
      `  ${workspace.workspaceId} : candidats ${workspace.candidates}, ${dryRun ? "à mettre à jour" : "mis à jour"} ${workspace.updated}, non attribués ${workspace.unattributed}${channels ? ` (${channels})` : ""}`,
    );
  }
  console.log("");
}

async function run(): Promise<void> {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}

void run();
