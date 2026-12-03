import type { TemplateSummary } from "@/server/services/email-templates";

/** Largeurs des lignes de texte, choisies selon la position du bloc : silhouette stable d'un rendu à l'autre. */
const TEXT_LINES = [
  ["w-[92%]", "w-[84%]", "w-[61%]"],
  ["w-[88%]", "w-[74%]"],
  ["w-[90%]", "w-[80%]", "w-[86%]", "w-[48%]"],
] as const;

const HEADING_WIDTHS = ["w-3/4", "w-2/3", "w-4/5"] as const;

/** Au-delà, la silhouette est coupée (la hauteur est fixe) : inutile de dessiner le reste. */
const MAX_BLOCKS = 10;

/**
 * Silhouette d'un Modèle calculée depuis la suite de ses blocs (ADR 008 §18) : composant pur, aucun contenu ni HTML.
 * Purement décorative : le nom et l'objet du Modèle sont donnés en texte à côté.
 */
export function TemplateSketch({ blockTypes }: { blockTypes: TemplateSummary["blockTypes"] }) {
  if (blockTypes.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border border-dashed bg-muted/40 p-3">
        <p className="text-center text-muted-foreground text-xs">Aperçu indisponible</p>
      </div>
    );
  }

  return (
    <div aria-hidden className="relative h-40 overflow-hidden rounded-lg border bg-background">
      <div className="mx-auto flex h-full max-w-[85%] flex-col gap-2.5 px-3 py-4">
        {blockTypes.slice(0, MAX_BLOCKS).map((type, index) => {
          const key = `${type}-${index}`;
          switch (type) {
            case "logo":
              return <span key={key} className="mx-auto block h-4 w-12 shrink-0 rounded-sm bg-muted-foreground/30" />;
            case "heading":
              return (
                <span
                  key={key}
                  className={`block h-2.5 shrink-0 rounded-sm bg-foreground/75 ${HEADING_WIDTHS[index % HEADING_WIDTHS.length]}`}
                />
              );
            case "text":
              return (
                <span key={key} className="flex shrink-0 flex-col gap-1.5">
                  {TEXT_LINES[index % TEXT_LINES.length].map((width) => (
                    <span key={width} className={`block h-1.5 rounded-sm bg-muted-foreground/25 ${width}`} />
                  ))}
                </span>
              );
            case "button":
              return <span key={key} className="block h-5 w-20 shrink-0 rounded-sm bg-primary" />;
            case "divider":
              return <span key={key} className="block h-px w-full shrink-0 bg-border" />;
            default:
              return null;
          }
        })}
      </div>
      {/* Fondu bas : la silhouette d'un long e-mail se coupe sans bord net */}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-background to-transparent" />
    </div>
  );
}
