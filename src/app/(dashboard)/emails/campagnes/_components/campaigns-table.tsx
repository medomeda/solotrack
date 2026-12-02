"use client";

import { useMemo } from "react";

import Link from "next/link";

import { type ColumnDef, useTable } from "@tanstack/react-table";

import { CampaignStatusBadge } from "@/components/emails/campaign-status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { TARGET_MODE_LABELS } from "@/lib/email-labels";
import { campaignDisplayStatus, formatDateTime, formatNumber, summarizeProgress } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import type { CampaignSummary } from "@/server/services/email-campaigns";

import { CampaignRowActions } from "./campaign-row-actions";
import { ProgressBar } from "./progress-bar";

const DESKTOP_ONLY = new Set(["target", "date"]);

function createColumns(canWrite: boolean, canAdmin: boolean): ColumnDef<DataTableFeatures, CampaignSummary>[] {
  return [
    {
      id: "name",
      header: "Campagne",
      cell: ({ row }) => (
        <div className="min-w-0">
          <Link
            href={`/emails/campagnes/${row.original.id}`}
            className="cursor-pointer font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {row.original.name}
          </Link>
          <span className="block max-w-80 truncate text-muted-foreground text-xs">
            {row.original.subject || "Sans objet"}
          </span>
        </div>
      ),
    },
    {
      id: "target",
      header: "Destinataires",
      cell: ({ row }) => {
        const campaign = row.original;
        if (!campaign.targetMode) return <span className="text-muted-foreground">Non choisis</span>;
        return (
          <div className="text-sm">
            <span className="block">{campaign.targetLabel ?? TARGET_MODE_LABELS[campaign.targetMode]}</span>
            {campaign.recipientCount !== null ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                {formatNumber(campaign.recipientCount)} destinataires
              </span>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "status",
      header: "Statut",
      cell: ({ row }) => {
        const campaign = row.original;
        const status = campaignDisplayStatus(campaign);
        const progress = summarizeProgress(campaign.progress);
        return (
          <div className="space-y-1.5">
            <CampaignStatusBadge status={status} />
            {status !== "draft" && progress.total > 0 ? (
              <div className="max-w-40 space-y-1">
                <ProgressBar percent={progress.percent} label={`Progression de ${campaign.name}`} />
                <span className="block text-muted-foreground text-xs tabular-nums">
                  {formatNumber(progress.sent)} sur {formatNumber(progress.total)} envoyés
                  {progress.failed > 0 ? `, ${formatNumber(progress.failed)} en échec` : ""}
                </span>
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "date",
      header: "Date",
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {formatDateTime(row.original.launchedAt ?? row.original.updatedAt)}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => <CampaignRowActions campaign={row.original} canWrite={canWrite} canAdmin={canAdmin} />,
    },
  ];
}

/** Liste des campagnes du workspace (TanStack Table v9, même rendu que la liste des quiz). */
export function CampaignsTable({
  campaigns,
  canWrite,
  canAdmin,
}: {
  campaigns: CampaignSummary[];
  canWrite: boolean;
  canAdmin: boolean;
}) {
  const columns = useMemo(() => createColumns(canWrite, canAdmin), [canWrite, canAdmin]);
  const table = useTable({ features: dataTableFeatures, columns, data: campaigns, getRowId: (row) => row.id });

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Table aria-label="Campagnes du workspace">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(
                    "h-10 px-4 font-medium text-muted-foreground text-xs",
                    DESKTOP_ONLY.has(header.column.id) && "hidden md:table-cell",
                    header.column.id === "actions" && "w-12",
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
