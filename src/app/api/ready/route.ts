/**
 * GET /api/ready : sonde « prête » (ADR 010 §6). `SELECT 1` borné à 2 s : 200 `{"status":"ok"}`, sinon 503
 * `{"status":"unavailable"}` (erreur journalisée par son seul nom). Pour la vérification après déploiement et une
 * surveillance externe ; le HEALTHCHECK du conteneur utilise `/api/health`. Exception exacte du proxy.
 */
import { NextResponse } from "next/server";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { log } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const READY_TIMEOUT_MS = 2_000;

const NO_STORE = { "Cache-Control": "no-store" };

class ReadyTimeoutError extends Error {
  override name = "ReadyTimeoutError";
}

async function pingDatabase(timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ReadyTimeoutError()), timeoutMs);
  });
  try {
    await Promise.race([db.execute(sql`select 1`), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  try {
    await pingDatabase(READY_TIMEOUT_MS);
    return NextResponse.json({ status: "ok" }, { headers: NO_STORE });
  } catch (e) {
    log("warn", "health.ready_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "GET", ...NO_STORE } });
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
