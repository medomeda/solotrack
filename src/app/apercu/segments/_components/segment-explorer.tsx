"use client";

import { useState } from "react";

import { Download, ListPlus, Plus } from "lucide-react";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { type MockSegment, segmentMembers } from "@/mocks/segments";

import { MockButton } from "../../_components/mock-button";
import { ColorDot, TagPill } from "../../_components/tag-pill";

const numberFormat = new Intl.NumberFormat("fr-FR");

export function SegmentExplorer({ segments }: { segments: readonly MockSegment[] }) {
  const [selectedId, setSelectedId] = useState(segments[0]?.id);
  const selected = segments.find((segment) => segment.id === selectedId) ?? segments[0];
  if (!selected) return null;
  const members = segmentMembers(selected);

  return (
    <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <nav aria-label="Segments enregistrés">
        <ul className="divide-y border-y">
          {segments.map((segment) => {
            const isSelected = segment.id === selected.id;
            return (
              <li key={segment.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(segment.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-3 border-l-2 px-3 py-3 text-left transition-colors hover:bg-muted",
                    isSelected ? "border-l-primary bg-accent" : "border-l-transparent",
                  )}
                >
                  <ColorDot color={segment.color} className="mt-1.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-sm">{segment.name}</span>
                    <span className="block text-muted-foreground text-xs">{segment.usedBy}</span>
                  </span>
                  <span className="shrink-0 text-right text-sm tabular-nums">
                    {numberFormat.format(segment.count)}
                    <span
                      className={cn("block text-xs", segment.delta >= 0 ? "text-success" : "text-muted-foreground")}
                    >
                      {segment.delta >= 0 ? "+" : "−"}
                      {Math.abs(segment.delta)} sur 7 j
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="min-w-0 space-y-8">
        <section className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-heading font-semibold text-2xl leading-7">{selected.name}</h2>
              <p className="mt-1 max-w-xl text-muted-foreground text-sm">{selected.description}</p>
            </div>
            <p className="text-right">
              <span className="block font-heading font-semibold text-3xl tabular-nums leading-9">
                {numberFormat.format(selected.count)}
              </span>
              <span className="text-muted-foreground text-xs">contacts</span>
            </p>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="font-semibold text-base">Règles</h3>
          <ul className="space-y-2">
            {selected.rules.map((rule, index) => (
              <li key={`${rule.field}-${rule.value}`} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-5 text-muted-foreground text-xs">{index === 0 ? "Si" : "et"}</span>
                <span className="rounded-md border bg-card px-3 py-1.5 font-medium">{rule.field}</span>
                <span className="text-muted-foreground">{rule.operator}</span>
                <span className="rounded-md border bg-secondary px-3 py-1.5 font-medium">{rule.value}</span>
              </li>
            ))}
          </ul>
          <MockButton variant="ghost" size="sm" message="Aperçu : ajoutera une condition au segment.">
            <Plus className="size-4" strokeWidth={1.75} />
            Ajouter une condition
          </MockButton>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-base">Aperçu des contacts</h3>
            <div className="flex flex-wrap gap-2">
              <MockButton variant="outline" size="sm" message="Aperçu : exportera ce segment en CSV (épic 1.3 prêt).">
                <Download className="size-4" strokeWidth={1.75} />
                Exporter
              </MockButton>
              <MockButton variant="outline" size="sm" message="Aperçu : disponible avec les séquences (Phase 3).">
                <ListPlus className="size-4" strokeWidth={1.75} />
                Ajouter à une séquence
              </MockButton>
            </div>
          </div>
          <div className="overflow-x-auto border-y">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Contact</TableHead>
                  <TableHead>Étape</TableHead>
                  <TableHead>Étiquettes</TableHead>
                  <TableHead className="text-right">Score</TableHead>
                  <TableHead className="text-right">Dernière activité</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((contact) => (
                  <TableRow key={contact.id} className="h-11 cursor-pointer">
                    <TableCell>
                      <span className="block font-medium">{contact.name}</span>
                      <span className="block text-muted-foreground text-xs">{contact.email}</span>
                    </TableCell>
                    <TableCell>{contact.stage}</TableCell>
                    <TableCell>
                      <span className="flex flex-wrap gap-1">
                        {contact.tags.slice(0, 2).map((tag) => (
                          <TagPill key={tag.name} color={tag.color} label={tag.name} />
                        ))}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{contact.score}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{contact.lastActivity}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-muted-foreground text-xs">
            {members.length} contacts affichés sur {numberFormat.format(selected.count)}.
          </p>
        </section>
      </div>
    </div>
  );
}
