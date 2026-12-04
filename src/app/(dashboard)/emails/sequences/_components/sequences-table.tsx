"use client";

import { useMemo } from "react";

import Link from "next/link";

import { type ColumnDef, useTable } from "@tanstack/react-table";
import { CircleAlert } from "lucide-react";

import { SequenceStatusBadge } from "@/components/emails/sequence-status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { formatDateTime, formatNumber, formatRate, plural } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import type { SequenceSummary } from "@/server/services/email-sequences";

/** Colonnes masquées sous 768 px : le nom, les inscrits et le statut suffisent à lire la liste sur téléphone. */
const DESKTOP_ONLY = new Set(["trigger", "steps", "clicks"]);
const NUMERIC = new Set(["steps", "enrolled", "clicks"]);

function createColumns(): ColumnDef<DataTableFeatures, SequenceSummary>[] {
  return [
    {
      id: "name",
      header: "Séquence",
      cell: ({ row }) => (
        <div className="min-w-0">
          <Link
            href={`/emails/sequences/${row.original.id}`}
            className="cursor-pointer break-words font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {row.original.name}
          </Link>
          <span className="block text-muted-foreground text-xs">
            Modifiée le {formatDateTime(row.original.updatedAt)}
          </span>
          {/* Sur téléphone, le déclencheur passe sous le nom */}
          <span className="block text-muted-foreground text-xs md:hidden">{row.original.triggerLabel}</span>
        </div>
      ),
    },
    {
      id: "trigger",
      header: "Déclencheur",
      cell: ({ row }) => {
        const sequence = row.original;
        if (sequence.trigger?.isMissing) {
          return (
            <span className="inline-flex items-center gap-1.5 text-sm text-warning">
              <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
              {sequence.triggerLabel}
            </span>
          );
        }
        return (
          <span className={cn("text-sm", sequence.trigger ? "" : "text-muted-foreground")}>
            {sequence.triggerLabel}
          </span>
        );
      },
    },
    {
      id: "steps",
      header: "E-mails",
      cell: ({ row }) => <span className="tabular-nums">{formatNumber(row.original.stepCount)}</span>,
    },
    {
      id: "enrolled",
      header: "Inscrits",
      cell: ({ row }) => {
        const sequence = row.original;
        return (
          <div className="text-sm tabular-nums">
            <span className="block">{formatNumber(sequence.enrolledActive)} en cours</span>
            <span className="block text-muted-foreground text-xs">
              sur {formatNumber(sequence.enrolledTotal)} {plural(sequence.enrolledTotal, "inscrit", "inscrits")}
            </span>
          </div>
        );
      },
    },
    {
      id: "clicks",
      header: "Clics",
      cell: ({ row }) => <span className="tabular-nums">{formatRate(row.original.clickRate)}</span>,
    },
    {
      id: "status",
      header: "Statut",
      cell: ({ row }) => <SequenceStatusBadge status={row.original.status} pausedReason={row.original.pausedReason} />,
    },
  ];
}

/** Liste des Séquences du workspace (TanStack Table v9, même rendu que la liste des Campagnes). */
export function SequencesTable({ sequences }: { sequences: SequenceSummary[] }) {
  const columns = useMemo(() => createColumns(), []);
  const table = useTable({ features: dataTableFeatures, columns, data: sequences, getRowId: (row) => row.id });

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Table aria-label="Séquences du workspace">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(
                    "h-10 px-4 font-medium text-muted-foreground text-xs",
                    DESKTOP_ONLY.has(header.column.id) && "hidden md:table-cell",
                    NUMERIC.has(header.column.id) && "text-right",
                  )}
                >
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id} className="h-16 hover:bg-muted/50">
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={cn(
                    "px-4 align-middle",
                    DESKTOP_ONLY.has(cell.column.id) && "hidden md:table-cell",
                    NUMERIC.has(cell.column.id) && "text-right",
                    cell.column.id === "name" && "min-w-40 whitespace-normal",
                  )}
                >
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
