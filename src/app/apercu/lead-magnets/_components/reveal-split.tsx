import { Lock } from "lucide-react";

/**
 * Principe de révélation 70/30 (PRD §4) : chaque lead magnet donne une valeur réelle gratuitement
 * et réserve la recommandation ultra-personnalisée à l'accompagnement.
 */
export function RevealSplit() {
  return (
    <div className="space-y-4">
      <div
        className="flex h-3 overflow-hidden rounded-full"
        role="img"
        aria-label="70 % offerts, 30 % réservés à l'accompagnement"
      >
        <span className="block w-[70%] bg-primary" />
        <span className="block w-[30%] bg-brand-terracotta" />
      </div>
      <div className="grid gap-6 text-sm sm:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <div className="space-y-1">
          <p className="font-medium">70 % offerts, tout de suite</p>
          <p className="text-muted-foreground">
            Un résultat réellement utile : le profil, les forces, un exercice à faire seule. La personne repart avec de
            la valeur, même si elle ne va pas plus loin.
          </p>
        </div>
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 font-medium">
            <Lock className="size-3.5" strokeWidth={1.75} aria-hidden />
            30 % réservés
          </p>
          <p className="text-muted-foreground">La recommandation personnalisée, dans l'accompagnement.</p>
        </div>
      </div>
    </div>
  );
}
