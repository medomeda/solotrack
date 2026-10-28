import Link from "next/link";

import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Nouvelle formation" };

const ACCESS = [
  { label: "Achat unique", detail: "Un paiement, un accès. Le plus simple.", isSelected: true },
  { label: "Abonnement", detail: "Un paiement mensuel, tant que l'élève reste inscrit.", isSelected: false },
] as const;

export default function Page() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          href="/apercu/formations"
          className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Formations
        </Link>
        <PageHeader
          title="Nouvelle formation"
          description="Trois informations pour démarrer. Le plan, les leçons, le prix et la publication se règlent ensuite dans le constructeur."
        />
      </div>

      <div className="max-w-2xl">
        <Panel title="Pour commencer">
          <form className="space-y-5" aria-label="Nouvelle formation">
            <div className="space-y-1.5">
              <Label htmlFor="formation-title">Titre</Label>
              <Input id="formation-title" readOnly placeholder="Par exemple : Révéler son leadership" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="formation-promise">Promesse</Label>
              <Input id="formation-promise" readOnly placeholder="Ce que l'élève saura faire à la fin" />
            </div>
            <fieldset className="space-y-2">
              <legend className="mb-1 font-medium text-sm">Type d'accès</legend>
              <ul className="grid gap-2 sm:grid-cols-2">
                {ACCESS.map((access) => (
                  <li
                    key={access.label}
                    aria-current={access.isSelected ? "true" : undefined}
                    className={cn(
                      "rounded-md border px-4 py-3 text-sm",
                      access.isSelected && "border-primary bg-accent",
                    )}
                  >
                    <span className="block font-medium">{access.label}</span>
                    <span className="block text-muted-foreground">{access.detail}</span>
                  </li>
                ))}
              </ul>
            </fieldset>
            <Button asChild className="cursor-pointer">
              <Link href="/apercu/formations/constructeur">
                Créer et ouvrir le constructeur
                <ArrowRight className="size-4" strokeWidth={1.75} />
              </Link>
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
