"use client";

import { useMemo } from "react";

import Link from "next/link";

import { type ColumnDef, useTable } from "@tanstack/react-table";

import { QuizStatusBadge, UnpublishedChangesBadge } from "@/components/lead-magnets/quiz-status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { cn } from "@/lib/utils";
import type { QuizListItem } from "@/server/services/quizzes";

import { formatCount, formatShortDate, quizDisplayTitle } from "./quiz-list-helpers";
import { QuizRowActions } from "./quiz-row-actions";

/** Colonnes masquées sur mobile : le titre, le statut et les actions restent visibles. */
const DESKTOP_ONLY = new Set(["completed", "updatedAt"]);

function createColumns(canWrite: boolean, canAdmin: boolean): ColumnDef<DataTableFeatures, QuizListItem>[] {
  return [
    {
      id: "title",
      header: "Quiz",
      cell: ({ row }) => (
        <div className="min-w-0">
          <Link
            href={`/lead-magnets/quiz/${row.original.id}`}
            className="cursor-pointer font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {quizDisplayTitle(row.original.title)}
          </Link>
          <span className="block text-muted-foreground text-xs">
            {row.original.status === "published" ? row.original.publicPath : "Lien public inactif"}
          </span>
        </div>
      ),
    },
    {
      id: "status",
      header: "Statut",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <QuizStatusBadge status={row.original.displayStatus} />
          {row.original.hasUnpublishedChanges && row.original.status !== "archived" ? (
            <UnpublishedChangesBadge />
          ) : null}
        </div>
      ),
    },
    {
      id: "completed",
      header: "Quiz terminés",
      cell: ({ row }) => <span className="tabular-nums">{formatCount(row.original.completedCount)}</span>,
    },
    {
      id: "updatedAt",
      header: "Modifié le",
      cell: ({ row }) => (
        <span className="text-muted-foreground tabular-nums">{formatShortDate(row.original.updatedAt)}</span>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => <QuizRowActions quiz={row.original} canWrite={canWrite} canAdmin={canAdmin} />,
    },
  ];
}

/** Liste des quiz du workspace (TanStack Table v9, rendu du tableau des contacts). */
export function QuizzesTable({
  quizzes,
  canWrite,
  canAdmin,
}: {
  quizzes: QuizListItem[];
  canWrite: boolean;
  canAdmin: boolean;
}) {
  const columns = useMemo(() => createColumns(canWrite, canAdmin), [canWrite, canAdmin]);
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: quizzes,
    getRowId: (row) => row.id,
  });

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Table aria-label="Quiz du workspace">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(
                    "h-10 px-4 font-medium text-muted-foreground text-xs",
                    DESKTOP_ONLY.has(header.column.id) && "hidden md:table-cell",
                    header.column.id === "completed" && "text-right",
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
                    cell.column.id === "completed" && "text-right",
                    cell.column.id === "title" && "min-w-40 whitespace-normal",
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
