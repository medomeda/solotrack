"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { type ColumnDef, useTable } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, SearchX, TriangleAlert, X } from "lucide-react";

import { ColorPill } from "@/components/color-pill";
import { ContactAvatar } from "@/components/contact-avatar";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatContactType, formatDate, getDisplayName } from "@/lib/contact-format";
import { type DataTableFeatures, dataTableFeatures } from "@/lib/data-table-features";
import { cn } from "@/lib/utils";
import { BULK_MAX_CONTACTS } from "@/server/schemas/contact-bulk";
import type { ContactListQuery, ContactSort } from "@/server/schemas/contact-filters";
import type { ContactListItem, ContactListPage, StageOption, TagOption } from "@/server/services/contact-types";

import { BulkActions, type BulkScopeChoice } from "./bulk-actions";
import { BulkEmailActions } from "./bulk-email-actions";
import { contactsHref, formatCount, pickFilters, pluralize } from "./contact-list-helpers";
import { ExportContactsButton, type ExportTarget } from "./export-contacts-button";

const EMPTY_VALUE = "—";
const MAX_VISIBLE_TAGS = 2;

type SortHandler = (sort: ContactSort) => void;

/** En-tête triable : bouton à bascule croissant / décroissant (l'état est porté par `aria-sort` du `th`). */
function SortHeader({
  label,
  sort,
  query,
  onSort,
}: {
  label: string;
  sort: ContactSort;
  query: ContactListQuery;
  onSort: SortHandler;
}) {
  const isActive = query.sort === sort;
  const Icon = query.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => onSort(sort)}
      title={`Trier par ${label.toLowerCase()}`}
      className="-mx-1 inline-flex cursor-pointer items-center gap-1 rounded-sm px-1 py-0.5 uppercase tracking-wide outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
      {isActive ? <Icon aria-hidden className="size-3.5" /> : null}
    </button>
  );
}

/** Direction au clic : nom A→Z d'abord, date plus récente d'abord ; un second clic sur la colonne triée inverse. */
function nextSortDirection(query: ContactListQuery, sort: ContactSort): ContactListQuery["dir"] {
  if (query.sort === sort) return query.dir === "asc" ? "desc" : "asc";
  return sort === "name" ? "asc" : "desc";
}

function createColumns(query: ContactListQuery, onSort: SortHandler): ColumnDef<DataTableFeatures, ContactListItem>[] {
  return [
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
      header: () => <SortHeader label="Contact" sort="name" query={query} onSort={onSort} />,
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-3">
          <ContactAvatar contact={row.original} />
          <div className="min-w-0">
            <Link
              href={`/contacts/${row.original.id}`}
              // La ligne entière est cliquable : on évite une double navigation
              onClick={(event) => event.stopPropagation()}
              className="focus-visible:ring-ring/50 block max-w-64 cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap rounded-sm font-medium outline-none hover:underline focus-visible:ring-3"
            >
              {getDisplayName(row.original)}
            </Link>
            <span className="block max-w-64 overflow-hidden text-ellipsis whitespace-nowrap text-muted-foreground text-xs">
              {row.original.email}
            </span>
          </div>
        </div>
      ),
    },
    {
      id: "type",
      header: "Type",
      cell: ({ row }) => <span className="text-sm">{formatContactType(row.original.type)}</span>,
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
          <ColorPill color={row.original.stageColor ?? "#888888"}>{row.original.stageName}</ColorPill>
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: "tags",
      header: "Étiquettes",
      cell: ({ row }) =>
        row.original.tags.length > 0 ? (
          <ul className="flex flex-wrap items-center gap-1">
            {row.original.tags.slice(0, MAX_VISIBLE_TAGS).map((tag) => (
              <li key={tag.id}>
                <ColorPill color={tag.color}>{tag.name}</ColorPill>
              </li>
            ))}
            {row.original.tags.length > MAX_VISIBLE_TAGS ? (
              <li className="text-muted-foreground text-xs" title={row.original.tags.map((tag) => tag.name).join(", ")}>
                +{row.original.tags.length - MAX_VISIBLE_TAGS}
              </li>
            ) : null}
          </ul>
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: "createdAt",
      header: () => <SortHeader label="Créé le" sort="created" query={query} onSort={onSort} />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">{formatDate(row.original.createdAt)}</span>
      ),
    },
  ];
}

/** Valeur de `aria-sort` d'une colonne triable, `undefined` pour les autres. */
function ariaSortFor(columnId: string, query: ContactListQuery): "ascending" | "descending" | "none" | undefined {
  let sort: ContactSort;
  if (columnId === "name") sort = "name";
  else if (columnId === "createdAt") sort = "created";
  else return undefined;
  if (query.sort !== sort) return "none";
  return query.dir === "asc" ? "ascending" : "descending";
}

type ContactsTableProps = {
  data: ContactListPage;
  query: ContactListQuery;
  hasFilters: boolean;
  stages: StageOption[];
  tags: TagOption[];
  canWrite: boolean;
  canConfigure: boolean;
  /** Une navigation (filtre, tri, page) est en cours : le tableau s'atténue. */
  isNavigating: boolean;
  onQueryChange: (next: ContactListQuery, mode?: "push" | "replace") => void;
  onResetFilters: () => void;
};

/** Tableau des contacts : filtrage, tri et pagination côté serveur, l'état vient de l'URL. */
export function ContactsTable({
  data,
  query,
  hasFilters,
  stages,
  tags,
  canWrite,
  canConfigure,
  isNavigating,
  onQueryChange,
  onResetFilters,
}: ContactsTableProps) {
  const router = useRouter();
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isFilterScope, setIsFilterScope] = useState(false);

  const columns = useMemo(
    () =>
      createColumns(query, (sort) =>
        onQueryChange({
          ...query,
          sort,
          dir: nextSortDirection(query, sort),
          page: 1,
        }),
      ),
    [query, onQueryChange],
  );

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

  const selectedIds = Object.keys(table.state.rowSelection).filter((id) => table.state.rowSelection[id]);
  const isPageSelected = data.items.length > 0 && selectedIds.length === data.items.length;
  const isFilterScopeActive = isFilterScope && isPageSelected;
  const canSelectAllMatching = canWrite && isPageSelected && data.total > data.items.length;
  const isOverBulkLimit = data.total > BULK_MAX_CONTACTS;

  useEffect(() => {
    if (isFilterScope && !isPageSelected) setIsFilterScope(false);
  }, [isFilterScope, isPageSelected]);

  const selectedCount = isFilterScopeActive ? data.total : selectedIds.length;
  const filters = pickFilters(query);

  function clearSelection() {
    table.setRowSelection({});
    setIsFilterScope(false);
  }

  function resolveExportTarget(): ExportTarget {
    if (isFilterScopeActive) return { kind: "filter", filters, count: data.total, isSelection: true };
    if (selectedIds.length > 0) return { kind: "ids", ids: selectedIds };
    if (hasFilters) return { kind: "filter", filters, count: data.total, isSelection: false };
    return { kind: "all" };
  }
  const exportTarget = resolveExportTarget();

  const bulkScope: BulkScopeChoice = isFilterScopeActive
    ? { kind: "filter", filters, count: data.total }
    : { kind: "ids", ids: selectedIds };

  let statusText = "Cochez des contacts pour n'exporter que la sélection.";
  if (selectedCount > 0) {
    statusText = `${formatCount(selectedCount)} ${pluralize(selectedCount, "contact sélectionné", "contacts sélectionnés")}`;
  } else if (canWrite) {
    statusText = "Cochez des contacts pour les exporter ou leur appliquer une action.";
  }

  const hasPrevious = data.page > 1;
  const hasNext = data.page < data.totalPages;

  if (data.total === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchX />
          </EmptyMedia>
          <EmptyTitle>Aucun contact ne correspond à ces filtres</EmptyTitle>
          <EmptyDescription>Modifiez la recherche ou retirez des filtres pour retrouver vos contacts.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" className="cursor-pointer" onClick={onResetFilters}>
            Réinitialiser les filtres
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg py-1",
          selectedCount > 0 ? "bg-accent px-3" : "px-0",
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {statusText}
          </p>
          {selectedCount > 0 && !isFilterScopeActive && canSelectAllMatching && !isOverBulkLimit ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto cursor-pointer p-0"
              onClick={() => setIsFilterScope(true)}
            >
              {hasFilters
                ? `Sélectionner les ${formatCount(data.total)} contacts qui correspondent au filtre`
                : `Sélectionner les ${formatCount(data.total)} contacts`}
            </Button>
          ) : null}
          {selectedCount > 0 && !isFilterScopeActive && canSelectAllMatching && isOverBulkLimit ? (
            <span className="text-muted-foreground text-xs">
              Plus de {formatCount(BULK_MAX_CONTACTS)} contacts : affinez les filtres pour agir sur l'ensemble.
            </span>
          ) : null}
          {selectedCount > 0 ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto cursor-pointer p-0"
              onClick={clearSelection}
            >
              Annuler la sélection
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && selectedCount > 0 ? (
            <BulkActions
              scope={bulkScope}
              stages={stages}
              tags={tags}
              onDone={clearSelection}
              onStale={clearSelection}
            />
          ) : null}
          {canWrite && selectedCount > 0 ? (
            <BulkEmailActions
              scope={bulkScope}
              canConfigure={canConfigure}
              onDone={clearSelection}
              onStale={clearSelection}
            />
          ) : null}
          <ExportContactsButton target={exportTarget} onLimitNotice={setExportNotice} />
        </div>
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
      <div
        aria-busy={isNavigating}
        className={cn("overflow-hidden rounded-lg border bg-card transition-opacity", isNavigating && "opacity-60")}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    aria-sort={ariaSortFor(header.column.id, query)}
                    className={cn(
                      "h-10 px-4 font-medium text-muted-foreground text-xs uppercase tracking-wide",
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
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                className="hover:bg-muted/50 h-16 cursor-pointer"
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
            ))}
          </TableBody>
        </Table>

        <nav aria-label="Pagination des contacts" className="flex items-center justify-between gap-2 border-t p-3">
          <p className="text-muted-foreground text-sm">
            Page {data.page} sur {Math.max(data.totalPages, 1)}
          </p>
          <div className="flex items-center gap-2">
            {hasPrevious ? (
              <Button asChild variant="outline" size="sm" className="cursor-pointer">
                <Link href={contactsHref({ ...query, page: data.page - 1 })}>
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
                <Link href={contactsHref({ ...query, page: data.page + 1 })}>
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
