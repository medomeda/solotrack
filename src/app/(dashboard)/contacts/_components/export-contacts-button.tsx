"use client";

import { useState } from "react";

import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { downloadTextFile, formatFileDate } from "@/lib/download-file.client";
import { exportContactsAction } from "@/server/actions/import";
import { EXPORT_MAX_ROWS } from "@/server/schemas/contact-import";

type ExportContactsButtonProps = {
  /** Identifiants cochés ; vide = tous les contacts. */
  selectedIds: string[];
  /** Appelé avec un message d'avertissement quand la limite d'export est dépassée, ou `null` sinon. */
  onLimitNotice: (message: string | null) => void;
};

/** Exporte la sélection (ou tous les contacts) en CSV : le fichier, BOM compris, vient de la Server Action. */
export function ExportContactsButton({ selectedIds, onLimitNotice }: ExportContactsButtonProps) {
  const [isExporting, setIsExporting] = useState(false);
  const count = selectedIds.length;

  async function handleExport() {
    if (isExporting) return;
    setIsExporting(true);
    onLimitNotice(null);
    try {
      const result = await exportContactsAction(count > 0 ? { ids: selectedIds } : {});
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
          `L'export est limité à ${EXPORT_MAX_ROWS} contacts : les contacts au-delà de cette limite ne figurent pas dans le fichier. Sélectionnez des contacts pour exporter le reste.`,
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
      {isExporting ? <Spinner /> : <Download />}
      {count > 0 ? `Exporter la sélection (${count})` : "Exporter tout"}
    </Button>
  );
}
