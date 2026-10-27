import type { ReactNode } from "react";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { AppSidebar } from "@/app/(dashboard)/_components/sidebar/app-sidebar";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { getPreference } from "@/server/server-actions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { LayoutControls } from "../(dashboard)/_components/header/layout-controls";
import { SearchDialog } from "../(dashboard)/_components/header/search-dialog";
import { ThemeSwitcher } from "../(dashboard)/_components/header/theme-switcher";
import { PreviewBanner } from "./_components/preview-banner";

export const metadata: Metadata = {
  title: {
    default: "Aperçu du produit",
    template: "%s · Aperçu",
  },
};

/**
 * Aperçu du produit : maquettes à données fictives (src/mocks), séparées de l'application réelle.
 * Même coquille que le tableau de bord (session exigée), navigation et bandeau propres.
 */
export default async function ApercuLayout({ children }: Readonly<{ children: ReactNode }>) {
  const context = await getWorkspaceContext();
  if (!context) redirect("/connexion");
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/connexion");
  const user = { name: session.user.name, email: session.user.email };

  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const [variant, collapsible] = await Promise.all([
    getPreference("sidebar_variant"),
    getPreference("sidebar_collapsible"),
  ]);

  return (
    <SidebarProvider
      defaultOpen={defaultOpen}
      style={{ "--sidebar-width": "calc(var(--spacing) * 64)" } as React.CSSProperties}
    >
      <AppSidebar user={user} variant={variant} collapsible={collapsible} section="apercu" />
      <SidebarInset
        className={cn(
          "[html[data-content-layout=centered]_&>*]:mx-auto",
          "[html[data-content-layout=centered]_&>*]:w-full",
          "[html[data-content-layout=centered]_&>*]:max-w-screen-2xl",
          "peer-data-[variant=inset]:border",
          "min-w-0 overflow-x-clip",
        )}
      >
        <header className="flex h-12 shrink-0 items-center gap-2 border-b">
          <div className="flex w-full items-center justify-between px-4 lg:px-6">
            <div className="flex items-center gap-1 lg:gap-2">
              <SidebarTrigger className="-ml-1" />
              <Separator
                orientation="vertical"
                className="mx-2 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
              />
              <SearchDialog />
            </div>
            <div className="flex items-center gap-2">
              <LayoutControls />
              <ThemeSwitcher />
            </div>
          </div>
        </header>
        <PreviewBanner />
        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden p-4 md:p-6 lg:p-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
