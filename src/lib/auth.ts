import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins/organization";

import * as schema from "@/db/schema";
import { ac, roles } from "@/lib/auth-permissions";
import { db } from "@/lib/db";

/**
 * Authentification (ADR 001) : BetterAuth + Drizzle + plugin organization (une organization = un workspace).
 *
 * - Connexion par e-mail et mot de passe uniquement en Phase 1 (pas de fournisseur externe, pas d'e-mail transactionnel).
 * - Inscription pilotée par `AUTH_SIGNUP_ENABLED` : fermée par défaut, à ouvrir explicitement (`true`) en local.
 * - Le workspace d'un nouvel utilisateur est créé par `ensureWorkspace()` (src/server/services/provision-workspace.ts),
 *   jamais par un appel public : la création d'organisation par les utilisateurs est donc désactivée.
 */
export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: process.env.AUTH_SIGNUP_ENABLED !== "true",
    minPasswordLength: 12,
    maxPasswordLength: 128,
  },
  advanced: {
    // Identifiants UUID partout (ADR 001), y compris pour les tables d'authentification.
    database: { generateId: "uuid" },
  },
  rateLimit: {
    // Activé dans tous les environnements (par défaut BetterAuth ne l'active qu'en production) et stocké en base :
    // un stockage en mémoire n'est pas partagé entre instances serverless.
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  plugins: [
    organization({
      ac,
      roles,
      creatorRole: "admin",
      allowUserToCreateOrganization: false,
    }),
    // Doit rester le dernier plugin : il pose les cookies de session depuis les Server Actions.
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
