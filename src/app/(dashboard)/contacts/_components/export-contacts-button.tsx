"use client";

import { useState } from "react";

import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { downloadTextFile, formatFileDate } from "@/lib/download-file.client";
import { exportContactsAction } from "@/server/actions/import";
import type { ContactFilters } from "@/server/schemas/contact-filters";
import { EXPORT_MAX_ROWS } from "@/server/schemas/contact-import";

import { formatCount } from "./contact-list-helpers";

/** Ce qu'exporte le bouton : les lignes cochées, les résultats d'un filtre, ou tous les contacts. */
export type ExportTarget =
  | { kind: "ids"; ids: string[] }
  | { kind: "filter"; filters: ContactFilters; count: number; isSelection: boolean }
  | { kind: "all" };

type ExportContactsButtonProps = {
  target: ExportTarget;
  /** Appelé avec un message d'avertissement quand la limite d'export est dépassée, ou `null` sinon. */
  onLimitNotice: (message: string | null) => void;
};

function buttonLabel(target: ExportTarget): string {
  switch (target.kind) {
    case "ids":
      return `Exporter la sélection (${target.ids.length})`;
    case "filter":
      if (target.isSelection) return `Exporter la sélection (${formatCount(target.count)})`;
      return target.count > 1 ? `Exporter les ${formatCount(target.count)} résultats` : "Exporter le résultat";
    case "all":
      return "Exporter tout";
  }
}

/** Exporte la sélection, les résultats du filtre ou tous les contacts en CSV : le fichier, BOM compris, vient de la Server Action. */
export function ExportContactsButton({ target, onLimitNotice }: ExportContactsButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  async function handleExport() {
    if (isExporting) return;
    setIsExporting(true);
    onLimitNotice(null);
    try {
      let input: { ids: string[] } | { filter: ContactFilters } | Record<string, never> = {};
      if (target.kind === "ids") input = { ids: target.ids };
      else if (target.kind === "filter") input = { filter: target.filters };
      const result = await exportContactsAction(input);
      if (!result.success) {
        toast.error(
          result.code === "UNAUTHORIZED"
            ? "Votre session a expiré. Reconnectez-vous puis réessayez."
            : "L'export a échoué. Réessayez dans un instant.",
        );
        return;
      }
      downloadTextFile(`contacts-${formatFileDate()}.csv`, result.data.csv);
      toast.success(
        `${result.data.count} contact${result.data.count > 1 ? "s" : ""} exporté${result.data.count > 1 ? "s" : ""}.`,
      );
      if (result.data.hasMoreRows) {
        onLimitNotice(
          target.kind === "filter"
            ? `L'export est limité à ${formatCount(EXPORT_MAX_ROWS)} contacts : les résultats au-delà de cette limite ne figurent pas dans le fichier. Affinez les filtres pour exporter le reste.`
            : `L'export est limité à ${EXPORT_MAX_ROWS} contacts : les contacts au-delà de cette limite ne figurent pas dans le fichier. Sélectionnez des contacts pour exporter le reste.`,
        );
      }
    } catch {
      toast.error("L'export a échoué : la connexion avec le serveur a été interrompue.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="cursor-pointer"
      disabled={isExporting}
      onClick={handleExport}
    >
      {isExporting ? <Spinner aria-label="Export en cours" /> : <Download />}
      {buttonLabel(target)}
    </Button>
  );
}
