"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { type ColumnDef, useTable } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { ColorDot } from "@/components/color-dot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatContactType, formatDate, getDisplayName } from "@/lib/contact-format";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import type { ContactListItem, ContactListPage } from "@/server/services/contact-types";

const EMPTY_VALUE = "—";

const columns: ColumnDef<DataTableFeatures, ContactListItem>[] = [
  {
    id: "name",
    header: "Nom",
    cell: ({ row }) => (
      <Link
        href={`/contacts/${row.original.id}`}
        // La ligne entière est cliquable : on évite une double navigation
        onClick={(event) => event.stopPropagation()}
        className="cursor-pointer rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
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
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: data.items,
    getRowId: (row) => row.id,
    manualPagination: true,
    rowCount: data.total,
    state: { pagination: { pageIndex: data.page - 1, pageSize: data.pageSize } },
  });

  const colCount = columns.length;
  const hasPrevious = data.page > 1;
  const hasNext = data.page < data.totalPages;

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id} className="h-10 px-4 font-medium text-foreground">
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
                className="h-12 cursor-pointer hover:bg-muted/40"
                onClick={() => router.push(`/contacts/${row.original.id}`)}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className="px-4 align-middle">
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={colCount} className="h-24 text-center text-muted-foreground">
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
  );
}
