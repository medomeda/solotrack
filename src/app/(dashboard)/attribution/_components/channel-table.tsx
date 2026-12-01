import Link from "next/link";

import { ArrowRight } from "lucide-react";

import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { channelLabel } from "@/lib/labels";
import type { AttributionCounts, AttributionRow } from "@/server/services/attribution";

import { barWidth, channelContactsHref, formatConversion, maxNewContacts, NOT_APPLICABLE } from "./attribution-helpers";

const numberFormat = new Intl.NumberFormat("fr-FR");
const count = (value: number) => numberFormat.format(value);

type ChannelTableProps = {
  rows: readonly AttributionRow[];
  total: AttributionCounts;
  from: string;
  to: string;
};

/**
 * Tableau « Du canal au client ». Sur petit écran, le conteneur défile (la page ne déborde jamais) et la colonne
 * « Canal » reste visible. Les colonnes « passage » n'ont pas de sens pour « Non attribué » : « — ».
 */
export function ChannelTable({ rows, total, from, to }: ChannelTableProps) {
  const max = maxNewContacts(rows);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: région défilante, atteignable au clavier
    <section className="overflow-x-auto" aria-label="Tableau Du canal au client" tabIndex={0}>
      <Table className="min-w-[44rem]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="sticky left-0 z-10 bg-background">Canal</TableHead>
            <TableHead className="text-right">Visites</TableHead>
            <TableHead className="text-right">Démarrages</TableHead>
            <TableHead className="text-right">Terminés</TableHead>
            <TableHead className="text-right">Capturés</TableHead>
            <TableHead className="w-56">Nouveaux contacts</TableHead>
            <TableHead className="text-right">Clients</TableHead>
            <TableHead className="text-right">Conversion</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const label = channelLabel(row.channel);
            const isUnattributed = row.channel === null;
            const passage = (value: number) => (isUnattributed ? NOT_APPLICABLE : count(value));
            return (
              <TableRow
                key={row.channel ?? "none"}
                className="h-12"
                data-testid={`attribution-row-${row.channel ?? "none"}`}
              >
                <TableCell className="sticky left-0 z-10 bg-background font-medium">
                  <span className={isUnattributed ? "text-muted-foreground" : undefined}>{label}</span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{passage(row.visits)}</TableCell>
                <TableCell className="text-right tabular-nums">{passage(row.starts)}</TableCell>
                <TableCell className="text-right tabular-nums">{passage(row.completions)}</TableCell>
                <TableCell className="text-right tabular-nums">{passage(row.captures)}</TableCell>
                <TableCell>
                  <span className="flex items-center gap-3">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <span
                        className="block h-full rounded-full bg-primary/80"
                        style={{ width: `${barWidth(row.newContacts, max)}%` }}
                      />
                    </span>
                    <span className="w-10 text-right tabular-nums">{count(row.newContacts)}</span>
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{count(row.clients)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatConversion(row.clients, row.newContacts)}
                </TableCell>
                <TableCell className="text-right">
                  <Link
                    href={channelContactsHref(row.channel, from, to)}
                    aria-label={`Voir les contacts : ${label}`}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm px-1 text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    Voir les contacts
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        <TableFooter className="bg-muted">
          <TableRow className="h-12 font-medium" data-testid="attribution-row-total">
            <TableCell className="sticky left-0 z-10 bg-muted">Total</TableCell>
            <TableCell className="text-right tabular-nums">{count(total.visits)}</TableCell>
            <TableCell className="text-right tabular-nums">{count(total.starts)}</TableCell>
            <TableCell className="text-right tabular-nums">{count(total.completions)}</TableCell>
            <TableCell className="text-right tabular-nums">{count(total.captures)}</TableCell>
            <TableCell>
              <span className="flex items-center gap-3">
                <span className="flex-1" aria-hidden />
                <span className="w-10 text-right tabular-nums">{count(total.newContacts)}</span>
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{count(total.clients)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {formatConversion(total.clients, total.newContacts)}
            </TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </section>
  );
}
