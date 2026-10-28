import type { ReactNode } from "react";

import { APP_CONFIG } from "@/config/app-config";

export default function Layout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main>
      <div className="grid h-dvh justify-center p-2 lg:grid-cols-2">
        <div className="relative order-2 hidden h-full flex-col justify-between rounded-3xl bg-primary p-10 text-primary-foreground lg:flex">
          <div className="space-y-4">
            <span aria-hidden className="block h-1 w-12 rounded-full bg-brand-terracotta" />
            <p className="font-heading font-semibold text-3xl leading-9">{APP_CONFIG.name}</p>
          </div>
          <div className="max-w-md space-y-3">
            <p className="font-heading font-semibold text-2xl leading-8">
              Toutes vos relations au même endroit, pour savoir qui contacter aujourd'hui et pourquoi.
            </p>
            <p className="text-primary-foreground/80 text-sm">
              Contacts, Parcours, e-mails, rendez-vous et formations, organisés autour de la personne.
            </p>
          </div>
        </div>
        <div className="relative order-1 flex h-full">{children}</div>
      </div>
    </main>
  );
}
