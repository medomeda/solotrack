import { Bold, Heading2, Image as ImageIcon, Italic, Link2, List } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";
import { ARTICLE_TAGS, CATEGORIES, CATEGORY_COLORS, EDITOR_ARTICLE, SEO } from "@/mocks/blog";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { ColorDot, TagPill } from "../../_components/tag-pill";
import { BlogTabs } from "../_components/blog-tabs";

export const metadata: Metadata = { title: "Éditeur d'article" };

const TOOLS = [
  { label: "Titre de section", icon: Heading2 },
  { label: "Gras", icon: Bold },
  { label: "Italique", icon: Italic },
  { label: "Liste", icon: List },
  { label: "Lien", icon: Link2 },
  { label: "Image", icon: ImageIcon },
] as const;

function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <span
      className="mt-1 block h-1 overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
    >
      <span className="block h-full rounded-full bg-primary" style={{ width: `${(value / max) * 100}%` }} />
    </span>
  );
}

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Éditeur d'article"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status="Brouillon" />
            <span>Enregistré il y a 2 minutes</span>
          </span>
        }
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : montrera l'article tel qu'il sera publié.">
              Prévisualiser
            </MockButton>
            <MockButton message="Aperçu : proposera de publier maintenant ou de programmer.">Publier</MockButton>
          </>
        }
      />
      <BlogTabs />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <ul className="flex flex-wrap gap-1 border-b pb-3" aria-label="Mise en forme">
            {TOOLS.map((tool) => (
              <li key={tool.label}>
                <MockButton
                  variant="ghost"
                  size="icon-sm"
                  aria-label={tool.label}
                  message={`Aperçu : appliquera « ${tool.label.toLowerCase()} » au texte sélectionné.`}
                >
                  <tool.icon className="size-4" strokeWidth={1.75} />
                </MockButton>
              </li>
            ))}
          </ul>

          <article className="space-y-5">
            <h2 className="font-heading font-semibold text-4xl leading-tight">{EDITOR_ARTICLE.title}</h2>
            <p className="text-lg leading-8">{EDITOR_ARTICLE.intro}</p>
            <h3 className="pt-2 font-heading font-semibold text-2xl leading-8">{EDITOR_ARTICLE.heading}</h3>
            {EDITOR_ARTICLE.paragraphs.map((paragraph) => (
              <p key={paragraph} className="leading-7">
                {paragraph}
              </p>
            ))}
            <aside className="space-y-1 border-l-2 border-l-brand-terracotta bg-accent/50 px-4 py-3">
              <p className="text-muted-foreground text-xs uppercase tracking-wide">Formulaire intégré</p>
              <p className="font-medium">{EDITOR_ARTICLE.form.name}</p>
              <p className="text-muted-foreground text-sm">{EDITOR_ARTICLE.form.detail}</p>
            </aside>
          </article>
        </div>

        <div className="space-y-10">
          <Panel title="Classement" description="Où l'article apparaît sur le blog">
            <div className="space-y-4 text-sm">
              <fieldset className="space-y-2">
                <legend className="mb-1 font-medium">Catégorie</legend>
                <ul className="flex flex-wrap gap-2">
                  {CATEGORIES.map((category) => {
                    const isSelected = category.name === "Management";
                    return (
                      <li
                        key={category.slug}
                        aria-current={isSelected ? "true" : undefined}
                        className={cn(
                          "flex items-center gap-1.5 rounded-full border px-3 py-1",
                          isSelected ? "border-primary bg-accent font-medium" : "text-muted-foreground",
                        )}
                      >
                        <ColorDot color={CATEGORY_COLORS[category.name]} />
                        {category.name}
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              <div className="space-y-2">
                <p className="font-medium">Mots-clés de l'article</p>
                <ul className="flex flex-wrap gap-2">
                  {ARTICLE_TAGS.slice(0, 3).map((tag) => (
                    <li key={tag}>
                      <TagPill color="ardoise" label={tag} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Panel>
          <Panel title="Référencement" description="Ce que voient les moteurs de recherche">
            <div className="space-y-5">
              <p className="flex items-baseline gap-3">
                <span className="font-heading font-semibold text-4xl tabular-nums leading-10">{SEO.score}</span>
                <span className="text-muted-foreground text-sm">sur 100 · correct, deux points à corriger</span>
              </p>
              <div className="space-y-4 text-sm">
                <div>
                  <p className="flex justify-between">
                    <span className="font-medium">Titre</span>
                    <span className="text-muted-foreground tabular-nums">
                      {SEO.titleLength} / {SEO.titleMax}
                    </span>
                  </p>
                  <Meter value={SEO.titleLength} max={SEO.titleMax} label="Longueur du titre" />
                </div>
                <div>
                  <p className="flex justify-between">
                    <span className="font-medium">Description</span>
                    <span className="text-muted-foreground tabular-nums">
                      {SEO.descriptionLength} / {SEO.descriptionMax}
                    </span>
                  </p>
                  <Meter value={SEO.descriptionLength} max={SEO.descriptionMax} label="Longueur de la description" />
                </div>
                <dl className="divide-y">
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-muted-foreground">Adresse</dt>
                    <dd className="break-all text-right">/{SEO.slug}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-muted-foreground">Mot-clé principal</dt>
                    <dd>{SEO.keyword}</dd>
                  </div>
                </dl>
              </div>
              <ul className="space-y-2 text-sm">
                {SEO.checks.map((check) => (
                  <li key={check.label} className="flex items-start gap-2">
                    <span
                      aria-hidden
                      className={cn(
                        "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full font-semibold text-[10px]",
                        check.ok ? "bg-success-subtle text-success" : "bg-warning-subtle text-warning",
                      )}
                    >
                      {check.ok ? "✓" : "!"}
                    </span>
                    <span>
                      <span className="sr-only">{check.ok ? "Fait : " : "À corriger : "}</span>
                      {check.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
