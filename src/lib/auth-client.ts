import { createAuthClient } from "better-auth/react";

/**
 * Client d'authentification côté navigateur. Il ne fait que déclencher des appels vers `/api/auth/*` :
 * toute décision d'accès reste vérifiée côté serveur (`getWorkspaceContext()`).
 */
export const authClient = createAuthClient();
