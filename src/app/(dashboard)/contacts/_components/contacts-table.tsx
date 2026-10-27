"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { type ColumnDef, useTable } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, TriangleAlert, X } from "lucide-react";

import { ColorDot } from "@/components/color-dot";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatContactType, formatDate, getDisplayName } from "@/lib/contact-format";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { cn } from "@/lib/utils";
import type { ContactListItem, ContactListPage } from "@/server/services/contact-types";

import { ExportContactsButton } from "./export-contacts-button";

const EMPTY_VALUE = "—";

const columns: ColumnDef<DataTableFeatures, ContactListItem>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        className="cursor-pointer"
        checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")}
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(value === true)}
        aria-label="Sélectionner tous les contacts de la page"
      />
    ),
    cell: ({ row }) => (
      // La ligne entière est cliquable : la case ne doit pas ouvrir la fiche
      // biome-ignore lint/a11y/noStaticElementInteractions: simple barrière contre la propagation du clic
      <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <Checkbox
          className="cursor-pointer"
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(value === true)}
          aria-label={`Sélectionner ${getDisplayName(row.original)}`}
        />
      </div>
    ),
  },
  {
    id: "name",
    header: "Nom",
    cell: ({ row }) => (
      <Link
        href={`/contacts/${row.original.id}`}
        // La ligne entière est cliquable : on évite une double navigation
        onClick={(event) => event.stopPropagation()}
        className="focus-visible:ring-ring/50 cursor-pointer rounded-sm font-medium outline-none hover:underline focus-visible:ring-3"
      >
        {getDisplayName(row.original)}
      </Link>
    ),
  },
  {
    id: "email",
    header: "E-mail",
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.email}</span>,
  },
  {
    id: "type",
    header: "Type",
    cell: ({ row }) => (
      <Badge variant="outline" className="rounded-sm">
        {formatContactType(row.original.type)}
      </Badge>
    ),
  },
  {
    id: "source",
    header: "Origine",
    cell: ({ row }) => row.original.sourceName ?? EMPTY_VALUE,
  },
  {
    id: "stage",
    header: "Étape",
    cell: ({ row }) =>
      row.original.stageName ? (
        <Badge variant="outline" className="gap-1.5 rounded-sm">
          {row.original.stageColor ? <ColorDot color={row.original.stageColor} /> : null}
          {row.original.stageName}
        </Badge>
      ) : (
        EMPTY_VALUE
      ),
  },
  {
    id: "tags",
    header: "Étiquettes",
    cell: ({ row }) =>
      row.original.tags.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {row.original.tags.map((tag) => (
            <li key={tag.id}>
              <Badge variant="outline" className="gap-1.5 rounded-sm">
                <ColorDot color={tag.color} />
                {tag.name}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        EMPTY_VALUE
      ),
  },
  {
    id: "createdAt",
    header: "Date de création",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatDate(row.original.createdAt)}</span>,
  },
];

/** Tableau des contacts : pagination manuelle, la page courante vient de l'URL (`?page=n`) et du serveur. */
export function ContactsTable({ data }: { data: ContactListPage }) {
  const router = useRouter();
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: data.items,
    getRowId: (row) => row.id,
    enableRowSelection: true,
    manualPagination: true,
    rowCount: data.total,
    state: { pagination: { pageIndex: data.page - 1, pageSize: data.pageSize } },
  });

  const colCount = columns.length;
  const hasPrevious = data.page > 1;
  const hasNext = data.page < data.totalPages;

  const selectedIds = Object.keys(table.state.rowSelection).filter((id) => table.state.rowSelection[id]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite" className="text-muted-foreground text-sm">
          {selectedIds.length > 0
            ? `${selectedIds.length} contact${selectedIds.length > 1 ? "s" : ""} sélectionné${selectedIds.length > 1 ? "s" : ""} sur cette page`
            : "Cochez des contacts pour n'exporter que la sélection."}
        </p>
        <ExportContactsButton selectedIds={selectedIds} onLimitNotice={setExportNotice} />
      </div>
      {exportNotice ? (
        <Alert>
          <TriangleAlert />
          <AlertDescription>{exportNotice}</AlertDescription>
          <AlertAction>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="cursor-pointer"
              aria-label="Fermer l'avertissement"
              onClick={() => setExportNotice(null)}
            >
              <X />
            </Button>
          </AlertAction>
        </Alert>
      ) : null}
      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={cn(
                      "text-foreground h-10 px-4 font-medium",
                      header.column.id === "select" && "w-10 pr-0",
                    )}
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="hover:bg-muted/40 h-12 cursor-pointer"
                  onClick={() => router.push(`/contacts/${row.original.id}`)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cn("px-4 align-middle", cell.column.id === "select" && "w-10 pr-0")}
                    >
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={colCount} className="text-muted-foreground h-24 text-center">
                  Cette page ne contient aucun contact.{" "}
                  <Link href="/contacts" className="cursor-pointer underline">
                    Revenir à la première page
                  </Link>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        <nav aria-label="Pagination des contacts" className="flex items-center justify-between gap-2 border-t p-3">
          <p className="text-muted-foreground text-sm">
            Page {data.page} sur {Math.max(data.totalPages, 1)}
          </p>
          <div className="flex items-center gap-2">
            {hasPrevious ? (
              <Button asChild variant="outline" size="sm" className="cursor-pointer">
                <Link href={`/contacts?page=${data.page - 1}`}>
                  <ChevronLeft />
                  Page précédente
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled>
                <ChevronLeft />
                Page précédente
              </Button>
            )}
            {hasNext ? (
              <Button asChild variant="outline" size="sm" className="cursor-pointer">
                <Link href={`/contacts?page=${data.page + 1}`}>
                  Page suivante
                  <ChevronRight />
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled>
                Page suivante
                <ChevronRight />
              </Button>
            )}
          </div>
        </nav>
      </div>
    </div>
  );
}
