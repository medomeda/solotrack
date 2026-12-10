import Link from "next/link";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { LoginForm } from "../_components/login-form";

// Rendu à chaque requête : `AUTH_SIGNUP_ENABLED` doit être lue à l'exécution (Coolify), jamais figée au build (ADR 010 §4).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connexion",
  description: "Connectez-vous à votre espace pour retrouver vos contacts et votre Parcours.",
};

export default function ConnexionPage() {
  const isSignupOpen = process.env.AUTH_SIGNUP_ENABLED === "true";

  return (
    <>
      <div className="mx-auto flex w-full flex-col justify-center space-y-8 sm:w-[350px]">
        <div className="space-y-2 text-center">
          <h1 className="font-medium text-3xl">Connexion à votre compte</h1>
          <p className="text-muted-foreground text-sm">Saisissez vos identifiants pour vous connecter.</p>
        </div>
        <LoginForm />
      </div>

      {isSignupOpen && (
        <div className="absolute top-5 flex w-full justify-end px-10">
          <div className="text-muted-foreground text-sm">
            Pas encore de compte ?{" "}
            <Link prefetch={false} className="cursor-pointer text-foreground" href="/inscription">
              S'inscrire
            </Link>
          </div>
        </div>
      )}

      <div className="absolute bottom-5 flex w-full justify-between px-10">
        <div className="text-sm">{APP_CONFIG.copyright}</div>
      </div>
    </>
  );
}
