"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import { ArrowDown, ArrowUp, List, Plus, Trash2 } from "lucide-react";

import { linkError, SpansEditor } from "@/components/emails/spans-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BLOCK_TYPE_LABELS,
  BLOCK_TYPES,
  blockSummary,
  createBlock,
  type EmailBlockType,
  moveItem,
  removeAt,
  replaceAt,
  type TextBlock,
  type TextItem,
} from "@/lib/email-blocks";
import { isPlaceholderUrl } from "@/lib/email-placeholders";
import { CAMPAIGN_FIELD_IDS } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import type { EmailBlock } from "@/server/schemas/email-content";

const TOUCH = "max-md:size-11";
export const blockFirstFieldId = (blockId: string) => `block-${blockId}-first`;

type BlockEditorProps = {
  blocks: readonly EmailBlock[];
  onChange: (blocks: EmailBlock[]) => void;
  isReadOnly: boolean;
  hasLogo: boolean;
};

/** Éditeur de blocs : ajouter, modifier, réordonner par flèches (cibles de 44 px sur mobile), retirer. */
export function BlockEditor({ blocks, onChange, isReadOnly, hasLogo }: BlockEditorProps) {
  const focusAfterAdd = useRef<string | null>(null);

  useEffect(() => {
    if (!focusAfterAdd.current) return;
    document.getElementById(blockFirstFieldId(focusAfterAdd.current))?.focus();
    focusAfterAdd.current = null;
  });

  function add(type: EmailBlockType) {
    const id = crypto.randomUUID();
    focusAfterAdd.current = id;
    onChange([...blocks, createBlock(type, id)]);
  }

  return (
    <div className="space-y-4">
      {blocks.length === 0 ? (
        <p className="rounded-md border border-dashed px-4 py-6 text-center text-muted-foreground text-sm">
          Aucun bloc pour le moment. Ajoutez un titre, un texte, un bouton…
        </p>
      ) : (
        <ol className="space-y-3">
          {blocks.map((block, index) => (
            <li key={block.id} className="space-y-3 rounded-lg border bg-card p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-1">
                <p className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">
                    {index + 1}. {BLOCK_TYPE_LABELS[block.type]}
                  </span>
                  <span className="ml-2 hidden text-muted-foreground sm:inline">{blockSummary(block)}</span>
                </p>
                {isReadOnly ? null : (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={cn("cursor-pointer", TOUCH)}
                      disabled={index === 0}
                      aria-label={`Monter le bloc ${index + 1} (${BLOCK_TYPE_LABELS[block.type]})`}
                      onClick={() => onChange(moveItem(blocks, index, index - 1))}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={cn("cursor-pointer", TOUCH)}
                      disabled={index === blocks.length - 1}
                      aria-label={`Descendre le bloc ${index + 1} (${BLOCK_TYPE_LABELS[block.type]})`}
                      onClick={() => onChange(moveItem(blocks, index, index + 1))}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={cn("cursor-pointer text-destructive hover:text-destructive", TOUCH)}
                      aria-label={`Retirer le bloc ${index + 1} (${BLOCK_TYPE_LABELS[block.type]})`}
                      onClick={() => onChange(removeAt(blocks, index))}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </div>
              <BlockBody
                block={block}
                index={index}
                isReadOnly={isReadOnly}
                hasLogo={hasLogo}
                onChange={(next) => onChange(replaceAt(blocks, index, next))}
              />
            </li>
          ))}
        </ol>
      )}

      {isReadOnly ? null : (
        <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">Ajouter un bloc</legend>
          {BLOCK_TYPES.map((type, index) => (
            <Button
              key={type}
              id={index === 0 ? CAMPAIGN_FIELD_IDS.blocks : undefined}
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer max-md:h-11"
              onClick={() => add(type)}
            >
              <Plus />
              {BLOCK_TYPE_LABELS[type]}
            </Button>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function BlockBody({
  block,
  index,
  isReadOnly,
  hasLogo,
  onChange,
}: {
  block: EmailBlock;
  index: number;
  isReadOnly: boolean;
  hasLogo: boolean;
  onChange: (block: EmailBlock) => void;
}) {
  const baseId = blockFirstFieldId(block.id);
  switch (block.type) {
    case "heading":
      return (
        <div className="space-y-1.5">
          <Label htmlFor={baseId}>Texte du titre</Label>
          <Input
            id={baseId}
            value={block.text}
            maxLength={150}
            disabled={isReadOnly}
            placeholder="Un titre court et clair"
            onChange={(event) => onChange({ ...block, text: event.target.value })}
          />
        </div>
      );
    case "button": {
      const error = linkError(block.url);
      // Lien d'un Modèle de départ (hôte en `.invalid`) : valide pour l'enregistrement, mais bloque l'envoi (ADR 008 §19)
      const isPlaceholder = error === null && isPlaceholderUrl(block.url);
      const urlHelpId = `${baseId}-url-help`;
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={baseId}>Libellé du bouton</Label>
            <Input
              id={baseId}
              value={block.label}
              maxLength={40}
              disabled={isReadOnly}
              placeholder="Réserver ma place"
              onChange={(event) => onChange({ ...block, label: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${baseId}-url`}>Adresse du lien</Label>
            <Input
              id={`${baseId}-url`}
              type="url"
              inputMode="url"
              value={block.url}
              maxLength={2000}
              disabled={isReadOnly}
              placeholder="https://exemple.fr/page"
              aria-invalid={error !== null || block.url.trim() === "" || isPlaceholder}
              aria-describedby={error !== null || isPlaceholder ? urlHelpId : undefined}
              onChange={(event) => onChange({ ...block, url: event.target.value })}
            />
            {error ? (
              <p id={urlHelpId} role="alert" className="text-destructive text-xs">
                {error}
              </p>
            ) : isPlaceholder ? (
              <p id={urlHelpId} className="text-destructive text-xs">
                Remplacez ce lien par votre propre adresse
              </p>
            ) : null}
          </div>
        </div>
      );
    }
    case "divider":
      return <p className="text-muted-foreground text-sm">Un filet horizontal entre deux parties du message.</p>;
    case "logo":
      return (
        <p className="text-muted-foreground text-sm">
          Le logo de votre Profil de marque.{" "}
          {hasLogo ? null : (
            <>
              Aucun logo n'est enregistré :{" "}
              <Link
                href="/parametres/profil-de-marque"
                className="cursor-pointer text-primary underline underline-offset-4"
              >
                ajoutez-en un
              </Link>
              .
            </>
          )}
        </p>
      );
    case "text":
      return <TextBody block={block} index={index} baseId={baseId} isReadOnly={isReadOnly} onChange={onChange} />;
  }
}

function TextBody({
  block,
  index,
  baseId,
  isReadOnly,
  onChange,
}: {
  block: TextBlock;
  index: number;
  baseId: string;
  isReadOnly: boolean;
  onChange: (block: EmailBlock) => void;
}) {
  const setItems = (items: TextItem[]) => onChange({ ...block, items });

  return (
    <div className="space-y-3">
      {block.items.map((item, itemIndex) => {
        const key = `${block.id}-${itemIndex}`;
        const firstId = itemIndex === 0 ? baseId : undefined;
        if (item.kind === "paragraph") {
          return (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm">Paragraphe</span>
                {isReadOnly || block.items.length < 2 ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer max-md:h-11"
                    onClick={() => setItems(removeAt(block.items, itemIndex))}
                  >
                    <Trash2 />
                    Retirer ce paragraphe
                  </Button>
                )}
              </div>
              <SpansEditor
                label={`Bloc ${index + 1}, paragraphe ${itemIndex + 1}`}
                spans={item.spans}
                isReadOnly={isReadOnly}
                firstFieldId={firstId}
                onChange={(spans) => setItems(replaceAt(block.items, itemIndex, { ...item, spans }))}
              />
            </div>
          );
        }
        return (
          <div key={key} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium text-sm">
                <List className="size-4" strokeWidth={1.75} aria-hidden />
                Liste à puces
              </span>
              {isReadOnly || block.items.length < 2 ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="cursor-pointer max-md:h-11"
                  onClick={() => setItems(removeAt(block.items, itemIndex))}
                >
                  <Trash2 />
                  Retirer cette liste
                </Button>
              )}
            </div>
            <ul className="space-y-2 border-l-2 pl-3">
              {item.items.map((spans, bulletIndex) => (
                <li key={`${key}-${bulletIndex}`} className="space-y-1">
                  <SpansEditor
                    label={`Bloc ${index + 1}, liste ${itemIndex + 1}, puce ${bulletIndex + 1}`}
                    spans={spans}
                    isReadOnly={isReadOnly}
                    firstFieldId={itemIndex === 0 && bulletIndex === 0 ? baseId : undefined}
                    onChange={(next) =>
                      setItems(
                        replaceAt(block.items, itemIndex, { ...item, items: replaceAt(item.items, bulletIndex, next) }),
                      )
                    }
                  />
                  {isReadOnly || item.items.length < 2 ? null : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="cursor-pointer max-md:h-11"
                      onClick={() =>
                        setItems(
                          replaceAt(block.items, itemIndex, { ...item, items: removeAt(item.items, bulletIndex) }),
                        )
                      }
                    >
                      <Trash2 />
                      Retirer la puce {bulletIndex + 1}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {isReadOnly ? null : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer max-md:h-11"
                onClick={() =>
                  setItems(replaceAt(block.items, itemIndex, { ...item, items: [...item.items, [{ text: "" }]] }))
                }
              >
                <Plus />
                Ajouter une puce
              </Button>
            )}
          </div>
        );
      })}
      {isReadOnly ? null : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer max-md:h-11"
            onClick={() => setItems([...block.items, { kind: "paragraph", spans: [{ text: "" }] }])}
          >
            <Plus />
            Ajouter un paragraphe
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer max-md:h-11"
            onClick={() => setItems([...block.items, { kind: "bullets", items: [[{ text: "" }]] }])}
          >
            <List />
            Ajouter une liste à puces
          </Button>
        </div>
      )}
    </div>
  );
}
