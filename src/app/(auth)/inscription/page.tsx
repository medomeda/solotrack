import Link from "next/link";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { RegisterForm } from "../_components/register-form";

// Rendu à chaque requête : `AUTH_SIGNUP_ENABLED` doit être lue à l'exécution (Coolify), jamais figée au build (ADR 010 §4).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inscription",
  description: "Créez votre compte pour gérer vos contacts et votre Parcours.",
};

export default function InscriptionPage() {
  const isSignupOpen = process.env.AUTH_SIGNUP_ENABLED === "true";

  return (
    <>
      <div className="mx-auto flex w-full flex-col justify-center space-y-8 sm:w-[350px]">
        {isSignupOpen ? (
          <>
            <div className="space-y-2 text-center">
              <h1 className="font-medium text-3xl">Créer votre compte</h1>
              <p className="text-muted-foreground text-sm">Renseignez vos informations pour vous inscrire.</p>
            </div>
            <RegisterForm />
          </>
        ) : (
          <div className="space-y-2 text-center">
            <h1 className="font-medium text-3xl">Les inscriptions sont fermées</h1>
            <p className="text-muted-foreground text-sm">
              La création de compte n'est pas ouverte pour le moment. Si vous avez déjà un compte, connectez-vous.
            </p>
          </div>
        )}
      </div>

      <div className="absolute top-5 flex w-full justify-end px-10">
        <div className="text-muted-foreground text-sm">
          Vous avez déjà un compte ?{" "}
          <Link prefetch={false} className="cursor-pointer text-foreground" href="/connexion">
            Se connecter
          </Link>
        </div>
      </div>

      <div className="absolute bottom-5 flex w-full justify-between px-10">
        <div className="text-sm">{APP_CONFIG.copyright}</div>
      </div>
    </>
  );
}
