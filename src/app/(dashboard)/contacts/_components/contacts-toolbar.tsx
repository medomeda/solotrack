"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { RotateCcw, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ACQUISITION_CHANNELS, CONTACT_TYPES, MARKETING_STATES } from "@/db/constants";
import { MARKETING_STATE_LABELS } from "@/lib/email-labels";
import { CHANNEL_LABELS, CONTACT_TYPE_LABELS, UNATTRIBUTED_CHANNEL_LABEL } from "@/lib/labels";
import {
  CONTACT_CHANNEL_NONE,
  CONTACT_TAG_NONE,
  type ContactListQuery,
  hasActiveContactFilters,
} from "@/server/schemas/contact-filters";
import type { SegmentSummary } from "@/server/schemas/segments";
import type { SourceOption, StageOption, TagOption } from "@/server/services/contact-types";

import { clearFilters, pickFilters } from "./contact-list-helpers";
import { CreatedFilter } from "./created-filter";
import { FacetFilter, type FacetOption } from "./facet-filter";
import { SaveSegmentDialog } from "./save-segment-dialog";
import { SegmentsPicker } from "./segments-picker";

const SEARCH_DEBOUNCE_MS = 300;

export type ContactsToolbarProps = {
  query: ContactListQuery;
  stages: StageOption[];
  tags: TagOption[];
  sources: SourceOption[];
  /** Segments enregistrés (filtres effectifs) : appliqués en un clic. */
  segments: SegmentSummary[];
  /** Administrateur : peut enregistrer le filtre actif comme Segment. */
  canConfigure: boolean;
  /** Applique une nouvelle requête (remise à la page 1 par l'appelant) ; `replace` évite d'empiler l'historique. */
  onQueryChange: (next: ContactListQuery, mode?: "push" | "replace") => void;
};

/** Barre d'outils de la Liste : recherche, filtres et réinitialisation. L'état vit dans l'URL. */
export function ContactsToolbar({
  query,
  stages,
  tags,
  sources,
  segments,
  canConfigure,
  onQueryChange,
}: ContactsToolbarProps) {
  const [search, setSearch] = useState(query.q);
  // Dernière valeur envoyée à l'URL : distingue un changement venu de la frappe d'un changement venu d'ailleurs
  const lastPushed = useRef(query.q);
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (query.q !== lastPushed.current) {
      lastPushed.current = query.q;
      setSearch(query.q);
    }
  }, [query.q]);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === lastPushed.current) return;
    const timer = window.setTimeout(() => {
      lastPushed.current = trimmed;
      onQueryChange({ ...queryRef.current, q: trimmed, page: 1 }, "replace");
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search, onQueryChange]);

  const typeOptions = useMemo<FacetOption[]>(
    () => CONTACT_TYPES.map((type) => ({ value: type, label: CONTACT_TYPE_LABELS[type] })),
    [],
  );
  const stageOptions = useMemo<FacetOption[]>(
    () => stages.map((stage) => ({ value: stage.id, label: stage.name, color: stage.color })),
    [stages],
  );
  const sourceOptions = useMemo<FacetOption[]>(
    () => sources.map((source) => ({ value: source.id, label: source.name })),
    [sources],
  );
  // « Non attribué » en tête : contacts sans canal (importés, saisis à la main, ou antérieurs à l'attribution)
  const channelOptions = useMemo<FacetOption[]>(
    () => [
      { value: CONTACT_CHANNEL_NONE, label: UNATTRIBUTED_CHANNEL_LABEL },
      ...ACQUISITION_CHANNELS.map((channel) => ({ value: channel, label: CHANNEL_LABELS[channel] })),
    ],
    [],
  );
  const consentOptions = useMemo<FacetOption[]>(
    () => MARKETING_STATES.map((state) => ({ value: state, label: MARKETING_STATE_LABELS[state] })),
    [],
  );
  const tagOptions = useMemo<FacetOption[]>(
    () => [
      { value: CONTACT_TAG_NONE, label: "Sans étiquette" },
      ...tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color })),
    ],
    [tags],
  );

  const apply = (patch: Partial<ContactListQuery>) => onQueryChange({ ...query, ...patch, page: 1 });
  const hasFilters = hasActiveContactFilters(query);
  const selectedTags = query.noTag ? [CONTACT_TAG_NONE, ...query.tagIds] : query.tagIds;

  function reset() {
    lastPushed.current = "";
    setSearch("");
    onQueryChange(clearFilters(query));
  }

  return (
    <search aria-label="Recherche et filtres des contacts" className="flex flex-wrap items-center gap-2">
      <div className="relative w-full min-w-48 sm:w-72">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher un contact"
          aria-label="Rechercher un contact"
          maxLength={100}
          autoComplete="off"
          className="pr-9 pl-8 [&::-webkit-search-cancel-button]:hidden"
        />
        {search ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer"
            aria-label="Vider la recherche"
            onClick={() => setSearch("")}
          >
            <X />
          </Button>
        ) : null}
      </div>

      <FacetFilter
        label="Type"
        options={typeOptions}
        selected={query.types}
        emptyMessage="Aucun type."
        onChange={(values) => apply({ types: values as ContactListQuery["types"] })}
      />
      <FacetFilter
        label="Étape"
        options={stageOptions}
        selected={query.stageIds}
        emptyMessage="Aucune étape n'est configurée."
        onChange={(values) => apply({ stageIds: values })}
      />
      <FacetFilter
        label="Origine"
        options={sourceOptions}
        selected={query.sourceIds}
        emptyMessage="Aucune origine pour le moment."
        onChange={(values) => apply({ sourceIds: values })}
      />
      <FacetFilter
        label="Canal"
        options={channelOptions}
        selected={query.channels}
        emptyMessage="Aucun canal."
        onChange={(values) => apply({ channels: values as ContactListQuery["channels"] })}
      />
      <FacetFilter
        label="Étiquette"
        options={tagOptions}
        selected={selectedTags}
        emptyMessage="Aucune étiquette."
        onChange={(values) =>
          apply({
            tagIds: values.filter((value) => value !== CONTACT_TAG_NONE),
            noTag: values.includes(CONTACT_TAG_NONE),
          })
        }
      />
      <FacetFilter
        label="Consentement"
        options={consentOptions}
        selected={query.marketing}
        emptyMessage="Aucun état."
        onChange={(values) => apply({ marketing: values as ContactListQuery["marketing"] })}
      />
      <CreatedFilter
        from={query.createdFrom}
        to={query.createdTo}
        withinDays={query.createdWithinDays}
        onChange={({ from, to, withinDays }) =>
          apply({ createdFrom: from, createdTo: to, createdWithinDays: withinDays })
        }
      />
      <SegmentsPicker
        segments={segments}
        onApply={(segment) => {
          lastPushed.current = segment.filters.q;
          setSearch(segment.filters.q);
          onQueryChange({ ...clearFilters(query), ...segment.filters, page: 1 });
        }}
      />

      {hasFilters && canConfigure ? <SaveSegmentDialog filters={pickFilters(query)} /> : null}
      {hasFilters ? (
        <Button type="button" variant="ghost" size="sm" className="cursor-pointer max-md:h-9" onClick={reset}>
          <RotateCcw />
          Réinitialiser
        </Button>
      ) : null}
    </search>
  );
}
