import { MARKETING_STATE_LABELS } from "@/lib/email-labels";
import { CONTACT_TYPE_LABELS, channelLabel } from "@/lib/labels";
import { CONTACT_CHANNEL_NONE, type ContactFilters } from "@/server/schemas/contact-filters";
import type { SourceOption, StageOption, TagOption } from "@/server/services/contact-types";

export type SegmentCatalog = { stages: StageOption[]; tags: TagOption[]; sources: SourceOption[] };

/** AAAA-MM-JJ -> JJ/MM/AAAA. */
function frenchDate(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function namesOf(ids: string[], options: { id: string; name: string }[]): string {
  return ids.map((id) => options.find((option) => option.id === id)?.name ?? "élément supprimé").join(", ");
}

/** Critères d'un Segment en phrases courtes (une puce par critère), pour l'écran Segments. */
export function describeSegmentFilters(filters: ContactFilters, catalog: SegmentCatalog): string[] {
  const chips: string[] = [];
  if (filters.q) chips.push(`Recherche : « ${filters.q} »`);
  if (filters.types.length > 0)
    chips.push(`Type : ${filters.types.map((type) => CONTACT_TYPE_LABELS[type]).join(", ")}`);
  if (filters.stageIds.length > 0) chips.push(`Étape : ${namesOf(filters.stageIds, catalog.stages)}`);
  if (filters.sourceIds.length > 0) chips.push(`Origine : ${namesOf(filters.sourceIds, catalog.sources)}`);
  if (filters.channels.length > 0)
    chips.push(
      `Canal : ${filters.channels.map((channel) => channelLabel(channel === CONTACT_CHANNEL_NONE ? null : channel)).join(", ")}`,
    );
  if (filters.marketing.length > 0)
    chips.push(`Consentement : ${filters.marketing.map((state) => MARKETING_STATE_LABELS[state]).join(", ")}`);
  if (filters.tagIds.length > 0 || filters.noTag) {
    const names = filters.tagIds.length > 0 ? [namesOf(filters.tagIds, catalog.tags)] : [];
    if (filters.noTag) names.push("Sans étiquette");
    chips.push(`Étiquette : ${names.join(", ")}`);
  }
  if (filters.createdFrom) chips.push(`Créé depuis le ${frenchDate(filters.createdFrom)}`);
  else if (filters.createdWithinDays) {
    chips.push(`Créé depuis moins de ${filters.createdWithinDays} ${filters.createdWithinDays > 1 ? "jours" : "jour"}`);
  }
  if (filters.createdTo) chips.push(`Créé jusqu'au ${frenchDate(filters.createdTo)}`);
  return chips;
}
