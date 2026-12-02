"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";

import { type ColumnDef, useTable } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, CircleAlert, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { SKIP_REASON_LABELS } from "@/lib/email-labels";
import { describeEmailError, displayName, EXCLUSION_ORDER, formatNumber, plural } from "@/lib/email-ui";
import { previewRecipientsAction } from "@/server/actions/email-campaigns";
import type { RecipientPreview } from "@/server/services/email-campaigns";

type RecipientSummaryProps = {
  campaignId: string;
  /** Change quand le ciblage change : relance le décompte. */
  refreshKey: string;
  /** Affiche la liste paginée des exclus (écran de confirmation). */
  showList: boolean;
  /** Le ciblage est une sélection d'un seul contact : motif d'exclusion explicité. */
  isSingleContact: boolean;
  onLoaded?: (summary: RecipientPreview | null) => void;
  /** Incrémenté par le parent pour forcer un nouveau décompte (nombre de destinataires modifié au lancement). */
  reloadToken?: number;
};

type ExcludedRow = RecipientPreview["excluded"][number];

const COLUMNS: ColumnDef<DataTableFeatures, ExcludedRow>[] = [
  {
    id: "contact",
    header: "Contact",
    cell: ({ row }) => (
      <Link
        href={`/contacts/${row.original.contactId}`}
        className="cursor-pointer outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="block font-medium">{displayName(row.original)}</span>
        <span className="block break-all text-muted-foreground text-xs">{row.original.email}</span>
      </Link>
    ),
  },
  {
    id: "reason",
    header: "Motif",
    cell: ({ row }) => SKIP_REASON_LABELS[row.original.reason],
  },
];

function ExcludedTable({ rows }: { rows: ExcludedRow[] }) {
  const columns = useMemo(() => COLUMNS, []);
  const table = useTable({ features: dataTableFeatures, columns, data: rows, getRowId: (row) => row.contactId });
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Table aria-label="Contacts exclus de l'envoi">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id} className="h-10 px-4 font-medium text-muted-foreground text-xs">
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id} className="min-h-12">
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className="whitespace-normal px-4 py-2 align-middle text-sm">
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Récapitulatif en direct « N destinataires, M exclus » ventilé par motif ; liste paginée des exclus à la confirmation. */
export function RecipientSummary({
  campaignId,
  refreshKey,
  showList,
  isSingleContact,
  onLoaded,
  reloadToken = 0,
}: RecipientSummaryProps) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "no_target" }
    | { kind: "error"; message: string }
    | { kind: "ready"; data: RecipientPreview }
  >({ kind: "loading" });
  const [retry, setRetry] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `onLoaded` est volontairement hors dépendances (callback du parent)
  useEffect(() => {
    let isCancelled = false;
    setState((current) => (current.kind === "ready" ? current : { kind: "loading" }));
    void (async () => {
      const result = await previewRecipientsAction({ campaignId, page });
      if (isCancelled) return;
      if (result.success) {
        setState({ kind: "ready", data: result.data });
        onLoaded?.(result.data);
      } else if (result.details?.reason === "no_target") {
        setState({ kind: "no_target" });
        onLoaded?.(null);
      } else {
        setState({ kind: "error", message: describeEmailError(result) });
        onLoaded?.(null);
      }
    })();
    return () => {
      isCancelled = true;
    };
  }, [campaignId, refreshKey, page, retry, reloadToken]);

  // Un nouveau ciblage repart de la première page
  // biome-ignore lint/correctness/useExhaustiveDependencies: réinitialisation quand le ciblage change
  useEffect(() => setPage(1), [refreshKey]);

  if (state.kind === "loading") {
    return <Skeleton className="h-20 w-full" aria-label="Calcul des destinataires" />;
  }
  if (state.kind === "no_target") {
    return (
      <p className="text-muted-foreground text-sm">Choisissez à qui envoyer pour voir le nombre de destinataires.</p>
    );
  }
  if (state.kind === "error") {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p className="flex items-start gap-2 text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {state.message}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer max-md:h-11"
          onClick={() => setRetry((n) => n + 1)}
        >
          Réessayer
        </Button>
      </div>
    );
  }

  const { data } = state;
  const reasons = EXCLUSION_ORDER.filter((reason) => data.excludedByReason[reason] > 0);

  return (
    <div className="space-y-4" aria-live="polite">
      <p className="flex items-center gap-2 text-base">
        <Users className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <span data-testid="recipient-count">
          <strong className="font-semibold tabular-nums">{formatNumber(data.recipientCount)}</strong>{" "}
          {plural(data.recipientCount, "destinataire", "destinataires")},{" "}
          <strong className="font-semibold tabular-nums">{formatNumber(data.excludedCount)}</strong>{" "}
          {plural(data.excludedCount, "exclu", "exclus")}
        </span>
      </p>
      {reasons.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {reasons.map((reason) => (
            <li key={reason} className="flex items-center justify-between gap-3 border-b py-1.5 last:border-b-0">
              <span>{SKIP_REASON_LABELS[reason]}</span>
              <span className="tabular-nums">{formatNumber(data.excludedByReason[reason])}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {data.ignoredCriteria > 0 ? (
        <p className="flex items-start gap-2 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {data.ignoredCriteria} {plural(data.ignoredCriteria, "critère ignoré", "critères ignorés")} (Étiquette, étape
          ou origine supprimée) : vérifiez le décompte avant d'envoyer.
        </p>
      ) : null}
      {data.recipientCount === 0 ? (
        <p role="alert" className="flex items-start gap-2 text-destructive text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {isSingleContact && reasons.length > 0
            ? `Ce contact ne peut pas recevoir de messages marketing : ${SKIP_REASON_LABELS[reasons[0] ?? "unknown_consent"].toLowerCase()}.`
            : "Aucun destinataire éligible : l'envoi est impossible avec ce ciblage."}
        </p>
      ) : null}

      {showList && data.excludedCount > 0 ? (
        <div className="space-y-2">
          <h3 className="font-medium text-sm">Contacts exclus</h3>
          <ExcludedTable rows={data.excluded} />
          {data.totalPages > 1 ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer max-md:h-11"
                disabled={data.page <= 1}
                onClick={() => setPage(data.page - 1)}
              >
                <ChevronLeft />
                Précédente
              </Button>
              <span className="text-muted-foreground tabular-nums">
                Page {data.page} sur {data.totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer max-md:h-11"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage(data.page + 1)}
              >
                Suivante
                <ChevronRight />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
