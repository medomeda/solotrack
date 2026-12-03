"use client";

import { useCallback, useMemo, useState } from "react";

import Link from "next/link";

import { type ColumnDef, useTable } from "@tanstack/react-table";
import { Eye } from "lucide-react";

import { HtmlFrame } from "@/components/emails/html-frame";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { MESSAGE_STATUS_LABELS, SKIP_REASON_LABELS, sendErrorLabel } from "@/lib/email-labels";
import { describeEmailError, displayName, formatDateTime } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import { getSimulatedMessageAction } from "@/server/actions/email-campaigns";
import type { CampaignMessageItem } from "@/server/services/email-campaigns";

const STATUS_TONES: Partial<Record<CampaignMessageItem["status"], string>> = {
  sent: "bg-success-subtle text-success",
  delivered: "bg-success-subtle text-success",
  failed: "bg-destructive/10 text-destructive",
  bounced: "bg-warning-subtle text-warning",
  complained: "bg-warning-subtle text-warning",
  queued: "bg-info-subtle text-info",
  sending: "bg-info-subtle text-info",
};

function detailOf(message: CampaignMessageItem): string {
  if (message.status === "failed") {
    const reason = sendErrorLabel(message.lastErrorCode);
    return `${reason || "Échec d'envoi"} (${message.attempts} ${message.attempts > 1 ? "tentatives" : "tentative"})`;
  }
  if (message.skipReason) return SKIP_REASON_LABELS[message.skipReason as keyof typeof SKIP_REASON_LABELS] ?? "";
  if (message.sentAt) return formatDateTime(message.sentAt);
  return "";
}

type ViewState =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; subject: string; html: string };

/** Messages d'une Campagne (TanStack Table v9) ; en mode simulé, « Voir le message » ouvre le rendu conservé. */
export function MessagesTable({ campaignId, messages }: { campaignId: string; messages: CampaignMessageItem[] }) {
  const [view, setView] = useState<ViewState>({ kind: "closed" });

  const open = useCallback(
    async (messageId: string) => {
      setView({ kind: "loading" });
      const result = await getSimulatedMessageAction({ campaignId, messageId });
      if (result.success) setView({ kind: "ready", subject: result.data.subject, html: result.data.html });
      else setView({ kind: "error", message: describeEmailError(result) });
    },
    [campaignId],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, CampaignMessageItem>[]>(
    () => [
      {
        id: "contact",
        header: "Destinataire",
        cell: ({ row }) =>
          row.original.contact ? (
            <Link
              href={`/contacts/${row.original.contact.id}`}
              className="cursor-pointer outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block font-medium">{displayName(row.original.contact)}</span>
              <span className="block break-all text-muted-foreground text-xs">{row.original.contact.email}</span>
            </Link>
          ) : (
            <span className="text-muted-foreground">Contact supprimé</span>
          ),
      },
      {
        id: "status",
        header: "Statut",
        cell: ({ row }) => (
          <span
            className={cn(
              "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 font-medium text-xs",
              STATUS_TONES[row.original.status] ?? "bg-muted text-muted-foreground",
            )}
          >
            {MESSAGE_STATUS_LABELS[row.original.status]}
          </span>
        ),
      },
      {
        id: "detail",
        header: "Détail",
        cell: ({ row }) => <span className="text-muted-foreground text-sm">{detailOf(row.original)}</span>,
      },
      {
        id: "view",
        header: () => <span className="sr-only">Voir le message</span>,
        cell: ({ row }) =>
          row.original.transport === "simulated" &&
          ["sent", "delivered", "bounced", "complained"].includes(row.original.status) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="cursor-pointer max-md:h-11"
              onClick={() => void open(row.original.id)}
            >
              <Eye />
              Voir le message
            </Button>
          ) : null,
      },
    ],
    [open],
  );
  const table = useTable({ features: dataTableFeatures, columns, data: messages, getRowId: (row) => row.id });

  return (
    <>
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table aria-label="Messages de la campagne">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={cn(
                      "h-10 px-4 font-medium text-muted-foreground text-xs",
                      header.column.id === "detail" && "hidden md:table-cell",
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
              <TableRow key={row.id} className="h-14 hover:bg-muted/50">
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn(
                      "whitespace-normal px-4 align-middle",
                      cell.column.id === "detail" && "hidden md:table-cell",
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

      <Dialog
        open={view.kind !== "closed"}
        onOpenChange={(isOpen) => (isOpen ? undefined : setView({ kind: "closed" }))}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Message simulé</DialogTitle>
            <DialogDescription>
              Mode simulé : ce message n'a pas été envoyé, il est conservé tel qu'il serait parti.
            </DialogDescription>
          </DialogHeader>
          {view.kind === "loading" ? <Skeleton className="h-96 w-full" aria-label="Chargement du message" /> : null}
          {view.kind === "error" ? (
            <p role="alert" className="text-destructive text-sm">
              {view.message}
            </p>
          ) : null}
          {view.kind === "ready" ? (
            <div className="overflow-hidden rounded-lg border">
              <p className="border-b bg-muted/50 px-4 py-2 text-sm">
                <span className="text-muted-foreground">Objet : </span>
                <span className="font-medium">{view.subject}</span>
              </p>
              <HtmlFrame html={view.html} title="Message simulé" className="h-[28rem]" />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
