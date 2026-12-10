/**
 * GET /api/health : sonde « vivant » (ADR 010 §6). Ne touche PAS la base : une base momentanément indisponible ne doit pas
 * faire redémarrer l'application en boucle (HEALTHCHECK de l'image, Coolify). Aucune information dans la réponse.
 * Exception exacte du proxy (`EXACT_PUBLIC_API_PATHS`).
 */
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export function GET() {
  return NextResponse.json({ status: "ok" }, { headers: NO_STORE });
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "GET", ...NO_STORE } });
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
