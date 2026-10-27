/**
 * POST /api/contacts : upsert d'un contact par e-mail dans le workspace de la session.
 * Contrat d'entrée des phases futures (Lead Magnet Manager, RDV, Formations) ; stable.
 *
 * Entrée : `Content-Type: application/json` obligatoire, corps JSON STRICT (toute clé inconnue,
 *   notamment `workspaceId`, est refusée : le workspace vient uniquement de la session) :
 *   - `email` (obligatoire, rogné et mis en minuscules, ≤ 254 caractères)
 *   - `firstName`, `lastName` (≤ 100), `phone` (≤ 40), `consentSource` (≤ 100) : optionnels
 *   - `type?` : "prospect" | autres valeurs de CONTACT_TYPES (défaut "prospect" à la création)
 *   - `sourceId?`, `pipelineStageId?` : UUID appartenant au workspace
 *   - `consentAt?` : date ISO 8601 avec fuseau (ex. "2026-01-31T10:00:00Z")
 *   Étape absente : première étape du workspace (par `position`).
 *
 * Sortie : `{ success: true, data: { id, created } }`
 *   - 201 : e-mail inconnu, contact créé (+ Activité `contact_created`, `metadata.origin = "api"`)
 *   - 200 : e-mail existant ; le contact n'est PAS écrasé : seuls les champs actuellement vides
 *     (prénom, nom, téléphone, consentement, origine, étape) sont complétés ; aucune Activité.
 * Ordre des contrôles : 415 (type de contenu) -> 401 (session) -> 400 (JSON puis Zod) -> 403 (rôle) -> service.
 * Échec : `{ success: false, error, code }` avec
 *   400 VALIDATION (corps illisible ou invalide), 401 UNAUTHORIZED, 403 FORBIDDEN (rôle sans écriture),
 *   404 NOT_FOUND (sourceId / pipelineStageId hors workspace), 415 (Content-Type non JSON),
 *   405 (autre méthode, en-tête `Allow: POST`), 422 NO_STAGE (aucune étape dans le workspace),
 *   500 INTERNAL. Jamais de trace ni de message interne.
 *
 * Points OUVERTS (non traités en Phase 1) :
 *   - L'authentification d'un appelant externe (clé d'API, serveur-à-serveur, quiz, n8n) n'est PAS définie :
 *     seule la session interne (cookie BetterAuth) est acceptée. À trancher avant la Phase 2.
 *   - La limitation de débit (429) de cette route n'est PAS faite.
 */
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { log } from "@/lib/logger";
import { fail, type ResultErrorCode } from "@/lib/result";
import { contactApiSchema } from "@/server/schemas/contacts-api";
import { upsertContactByEmail } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

const STATUS_BY_CODE: Record<ResultErrorCode, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  VALIDATION: 400,
  NOT_FOUND: 404,
  DUPLICATE: 409,
  NAME_TAKEN: 409,
  NO_STAGE: 422,
  STAGE_NOT_EMPTY: 409,
  LAST_STAGE: 409,
  INTERNAL: 500,
};

function errorResponse(code: ResultErrorCode) {
  return NextResponse.json(fail(code), { status: STATUS_BY_CODE[code] });
}

export async function POST(request: Request) {
  // Anti-CSRF : un formulaire inter-sites ne peut pas envoyer application/json sans pré-vérification CORS
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json(
      { success: false, error: "Type de contenu non supporté", code: "VALIDATION" },
      { status: 415 },
    );
  }

  const ctx = await getWorkspaceContext();
  if (!ctx) return errorResponse("UNAUTHORIZED");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("VALIDATION");
  }

  const parsed = contactApiSchema.safeParse(body);
  if (!parsed.success) return errorResponse("VALIDATION");

  if (!can(ctx.role, "write")) return errorResponse("FORBIDDEN");

  try {
    const result = await upsertContactByEmail(ctx, parsed.data);
    if (!result.success) return NextResponse.json(result, { status: STATUS_BY_CODE[result.code ?? "INTERNAL"] });

    log("info", "api.contacts.upsert", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      created: result.data.created,
    });
    revalidatePath("/contacts");
    revalidatePath("/contacts/[id]", "page");
    return NextResponse.json(result, { status: result.data.created ? 201 : 200 });
  } catch (e) {
    log("error", "api.contacts.upsert_failed", {
      workspaceId: ctx.workspaceId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return errorResponse("INTERNAL");
  }
}

function methodNotAllowed() {
  return NextResponse.json(
    { success: false, error: "Méthode non autorisée", code: "VALIDATION" },
    { status: 405, headers: { Allow: "POST" } },
  );
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
export const OPTIONS = methodNotAllowed;
export const HEAD = methodNotAllowed;
